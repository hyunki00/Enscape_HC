import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PhotoModal } from "../../components/Modal.jsx";
import { CompanyLogo } from "../../components/Layout.jsx";
import { api, fmt } from "../../api.js";

/* 휴대폰 화면 [담당: A]
   1 시작: 법인/개인 → 차량(개인은 바로 등록 가능) · 사용자 · 출발지 · 프로젝트 → 출발 계기판 촬영/업로드
   2 출발 확인: AI ODO 확인 · 수정, 출발 일시, 목적지 (+ 개인: 경유지 · 업체 · 외근/출장 · 계정과목 · 문서번호)
   3 운행 중 → 도착 계기판 촬영/업로드
   4 도착 확인: AI ODO 확인 · 수정, 도착 일시, 거리, 경비 (법인: 주유 · 카드 / 개인: 유류비 · 통행료 · 주차 · 일비 · 휴일 · 기타)
   5 저장 완료: 거리 · 경고
   카메라와 기존 사진 둘 다: accept="image/*" (capture를 붙이지 않으면 휴대폰이 둘 중 고르게 해 줌) */

const local = (s) => (s ? s.slice(0, 16) : "");                       // "2026-12-19T11:56:00" → datetime-local 값
const toInt = (v) => (v === "" || v == null ? null : Number(String(v).replace(/[^\d]/g, "")));
const label = (v) => String(v).replace(/\s+/g, "");                   // "외    근" → "외근" (값은 엑셀 그대로 저장)

function Tabs({ value, onChange, items }) {
  return (
    <div role="tablist" aria-label="차량 구분" className="segmented-tabs mobile-tabs">
      {items.map(([k, text]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}>{text}</button>
      ))}
    </div>
  );
}

function Field({ label: text, children, hint }) {
  return <label className="field">{text}{children}{hint && <span style={{ fontSize: 13, fontWeight: 400 }}>{hint}</span>}</label>;
}

function NameField({ people, user, setUser }) {
  const [open, setOpen] = useState(false);
  const input = useRef(null);
  const matches = people.users.filter(person => person.name.includes(user.user_name.trim()));

  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    function fitList() {
      const field = input.current;
      const height = viewport?.height ?? window.innerHeight;
      const limit = Math.min(208, Math.max(52, height - field.offsetHeight - 64));
      field.parentElement.style.setProperty("--list-height", limit + "px");
      const top = field.getBoundingClientRect().top - (viewport?.offsetTop ?? 0);
      if (top < 0 || top + field.offsetHeight + limit + 12 > height) {
        field.scrollIntoView({ block: "start" });
      }
    }
    fitList();
    viewport?.addEventListener("resize", fitList);
    return () => viewport?.removeEventListener("resize", fitList);
  }, [open]);

  return (
    <div className="field" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <label htmlFor="driver-name">이름</label>
      <input id="driver-name" ref={input} className="inp" value={user.user_name}
        autoComplete="off" onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}
        onChange={event => {
          const name = event.target.value;
          const person = people.users.find(row => row.name === name);
          setUser({ user_name: name, dept: person ? person.dept : user.dept });
          setOpen(true);
        }} />
      {open && matches.length > 0 && (
        <div className="driver-options" role="group" aria-label="이름 검색 결과">
          {matches.map((person, index) => (
            <button type="button" key={index} onMouseDown={event => event.preventDefault()}
              onClick={() => {
                setUser({ user_name: person.name, dept: person.dept });
                setOpen(false);
                input.current.blur();
              }}>
              <span>{person.name}</span><span>{person.dept}</span>
            </button>
          ))}
        </div>
      )}
      <span style={{ fontSize: 13, fontWeight: 400 }}>
        {people.source === "erp" ? "ERP 조직도에서 고르면 부서가 채워져요" : "조직도 연결 전 · 임시 데이터 · 직접 입력"}
      </span>
    </div>
  );
}

function Money({ label: text, value, onChange, unit = "원" }) {
  return (
    <Field label={`${text} (${unit})`}>
      <input className="inp num" inputMode="numeric" value={value ?? ""} placeholder="0"
        onChange={(e) => onChange(toInt(e.target.value))} />
    </Field>
  );
}

function PhotoPreview({ file }) {
  const [src, setSrc] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setFailed(false);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!src || failed) {
    return <div className="trip-preview">{failed ? "미리보기 불가" : "사진 미리보기"}</div>;
  }
  return (
    <>
      <button className="trip-preview" aria-label="계기판 사진 확대" onClick={() => setExpanded(true)}>
        <img src={src} alt="계기판 미리보기" onError={() => setFailed(true)} />
      </button>
      {expanded && <PhotoModal title="계기판 사진" src={src} onClose={() => setExpanded(false)} />}
    </>
  );
}

function PhotoButton({ label: text, onPick, busy, disabled, secondary }) {
  const ref = useRef();
  return (
    <>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { e.target.files[0] && onPick(e.target.files[0]); e.target.value = ""; }} />
      <button className={`btn ${secondary ? "btn-s" : "btn-p"} m-btn`} disabled={busy || disabled} onClick={() => ref.current.click()}>{busy ? "AI가 계기판을 읽는 중…" : text}</button>
    </>
  );
}

function OdoConfirm({ title, ai, value, setValue, photo, takenAt, showTaken }) {
  const bad = ai.status !== "ok";
  return (
    <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2>{title}</h2><span className={`badge ${bad ? "warn" : "info"}`}>{bad ? "확인 필요" : "AI 인식"}</span>
      </div>
      {photo && <img className="photo" src={api.photoUrl(photo)} alt={`${title} 사진`} />}
      <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 14 }}>
        AI 인식값 {ai.odo_km == null ? "없음 (판독 실패 · 다시 찍거나 직접 입력)" : `${fmt(ai.odo_km)} km`}
      </p>
      <Field label="누적 주행거리 ODO (km)">
        <input className={`inp num ${!value ? "error" : ""}`} inputMode="numeric" value={value ?? ""} placeholder="직접 입력"
          onChange={(e) => setValue(toInt(e.target.value))} />
      </Field>
      {showTaken && (
        <p style={{ margin: 0, fontSize: 14 }}>사진 촬영 시각 {takenAt
          ? <span className="badge ok">{new Date(takenAt).toLocaleString("ko-KR", { hour12: false })}</span>
          : <span className="badge warn">미확인</span>}</p>
      )}
    </section>
  );
}

export default function MobileTrip() {
  const [kind, setKind] = useState("corporate");
  const [vehicles, setVehicles] = useState([]);
  const [vid, setVid] = useState("");
  const [newCar, setNewCar] = useState(null);                      // 개인차량 등록 폼 {plate, model}
  const [user, setUser] = useState({ user_name: "", dept: "" });
  const [people, setPeople] = useState({ source: "temp", users: [] });
  const [projects, setProjects] = useState({ source: "erp", projects: [], state: "idle" });
  const [lists, setLists] = useState({ accounts: [], sub_accounts: {}, trip_types: [], companies: [] });
  const [rate, setRate] = useState(190);
  const [info, setInfo] = useState({ origin: "본사", project: "" }); // 출발 전 입력
  const [form, setForm] = useState({});                             // 확인 단계 입력 (PATCH로 보냄)
  const [manualFuel, setManualFuel] = useState(false);
  const [trip, setTrip] = useState(null);
  const [ai, setAi] = useState(null);
  const [odo, setOdo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saved, setSaved] = useState(false);

  const loadVehicles = () => api.vehicles().then(setVehicles);
  useEffect(() => {
    const q = info.project.trim();
    let active = true;
    if (q.length < 2) {
      setProjects({ source: "erp", projects: [], state: "idle" });
      return;
    }
    setProjects({ source: "erp", projects: [], state: "searching" });
    const timer = setTimeout(() => {
      api.projects(q.slice(0, 50)).then(r => {
        if (active) setProjects(r);
      }).catch(() => {
        if (active) setProjects({ source: "temp", projects: [], state: "unavailable" });
      });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [info.project]);
  useEffect(() => {
    loadVehicles();
    api.orgUsers("").then(setPeople).catch(() => {});
    api.lists().then(setLists).catch(() => {});
    api.health().then((h) => setRate(h.fuel_rate)).catch(() => {});
  }, []);

  const personal = kind === "personal";
  const myCars = vehicles.filter((v) => v.kind === kind && (!personal || !v.owner || v.owner === user.user_name));
  const step = saved ? "saved" : !trip ? "start" : trip.status === "driving" ? (ai ? "confirmStart" : "driving") : "confirmEnd";
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v?.target ? v.target.value : v }));
  const run = async (fn) => { setBusy(true); setError(null); try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); } };

  const addCar = () => run(async () => {
    const v = await api.createVehicle({ plate: newCar.plate.trim(), model: newCar.model.trim(), kind: "personal", owner: user.user_name || null });
    await loadVehicles(); setVid(String(v.id)); setNewCar(null);
  });

  const start = (photo) => run(async () => {
    setPreview(photo);
    const r = await api.startTrip({ vehicle_id: vid, ...user, origin: info.origin, project: info.project }, photo);
    setTrip(r.trip); setAi(r.ai); setOdo(r.ai.odo_km);
    setForm({ start_at: local(r.trip.start_at), destination: "", via: "", company: "", trip_type: lists.trip_types[0] || "", account: lists.accounts.find((a) => a.includes("여비교통")) || lists.accounts[0] || "", doc_no: "" });
  });
  const saveStart = () => run(async () => {
    const p = { start_odo: odo, start_at: form.start_at || null, destination: form.destination, origin: info.origin, project: info.project };
    if (personal) Object.assign(p, { via: form.via, company: form.company, trip_type: form.trip_type, account: form.account, doc_no: form.doc_no,
      ...(form.sub_account ? { memo: `세부계정: ${form.sub_account}` } : {}) });
    setTrip(await api.patchTrip(trip.id, p)); setAi(null); setPreview(null);
  });
  const end = (photo) => run(async () => {
    setPreview(photo);
    const r = await api.endTrip(trip.id, photo);
    setTrip(r.trip); setAi(r.ai); setOdo(r.ai.odo_km);
    setForm((f) => ({ ...f, end_at: local(r.trip.end_at) }));
  });

  const distance = odo != null && trip?.start_odo != null ? odo - trip.start_odo : null;
  const timeWrong = form.end_at && form.start_at && form.end_at < form.start_at;
  const autoFuel = Math.max(distance || 0, 0) * rate;
  const saveEnd = () => run(async () => {
    const p = { end_odo: odo, end_at: form.end_at || null };
    if (personal) Object.assign(p, { toll: form.toll, parking: form.parking, daily_allowance: form.daily_allowance,
      holiday_pay: form.holiday_pay, other_cost: form.other_cost, fuel_manual: manualFuel ? form.fuel_manual ?? 0 : null });
    else Object.assign(p, { fuel_liter: form.fuel_liter, fuel_amount: form.fuel_amount, card_type: form.fuel_amount ? form.card_type || "법인" : null });
    setTrip(await api.patchTrip(trip.id, p)); setSaved(true); setPreview(null);
  });
  const reset = () => { setTrip(null); setAi(null); setOdo(null); setForm({}); setSaved(false); setManualFuel(false); setError(null); };

  return (
    <div className="m-page">
      <CompanyLogo />
      <header className="mobile-header">
        <h1>운행 기록</h1>
        <div><Link to="/me/reservations">예약</Link><Link to="/">처음으로</Link></div>
      </header>

      {step === "start" && (
        <>
          <Tabs value={kind} onChange={(k) => { setKind(k); setVid(""); }} items={[["corporate", "법인차량"], ["personal", "개인차량"]]} />
          <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <NameField people={people} user={user} setUser={setUser} />
            <Field label="부서"><input className="inp" value={user.dept} onChange={(e) => setUser({ ...user, dept: e.target.value })} /></Field>
            <Field label="차량">
              <select className="inp" value={vid} onChange={(e) => setVid(e.target.value)}>
                <option value="">{myCars.length ? "차량 선택" : personal ? "등록된 개인차량 없음" : "차량 없음"}</option>
                {myCars.map((v) => <option key={v.id} value={v.id} disabled={v.repairing}>{v.plate} {v.model}{v.repairing && " · 수리중"}</option>)}
              </select>
            </Field>
            {personal && !newCar && <button className="btn btn-s m-btn" onClick={() => setNewCar({ plate: "", model: "" })}>개인차량 등록</button>}
            {personal && newCar && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 12, borderTop: "1px solid var(--blue-200)" }}>
                <Field label="차량 번호"><input className="inp" value={newCar.plate} placeholder="예: 34나5678" onChange={(e) => setNewCar({ ...newCar, plate: e.target.value })} /></Field>
                <Field label="차종"><input className="inp" value={newCar.model} placeholder="예: 아반떼" onChange={(e) => setNewCar({ ...newCar, model: e.target.value })} /></Field>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn btn-s m-btn" onClick={() => setNewCar(null)}>취소</button>
                  <button className="btn btn-p m-btn" disabled={busy || !newCar.plate.trim() || !newCar.model.trim()} onClick={addCar}>등록</button>
                </div>
              </div>
            )}
            <Field label="출발지"><input className="inp" value={info.origin} onChange={(e) => setInfo({ ...info, origin: e.target.value })} /></Field>
            <Field label="프로젝트" hint={({ idle: "ERP 프로젝트 · 번호나 이름 2자 이상 입력", searching: "ERP 검색 중…", ok: `검색 결과 ${projects.projects.length}건 · 목록에서 선택`, empty: "일치하는 프로젝트가 없어요", unrecognized: "ERP 응답 형식을 확인해야 해요", unavailable: "ERP 검색 연결 실패 · 직접 입력 가능" })[projects.state] || "프로젝트 번호나 이름을 입력해 주세요"}>
              <input className="inp" list="projects" value={info.project} autoComplete="off" placeholder="선택 안 함"
                onChange={(e) => setInfo({ ...info, project: e.target.value })} />
              <datalist id="projects">{projects.projects.map((p) => <option key={p.code + p.name} value={p.name}>{p.code}</option>)}</datalist>
            </Field>
          </section>
        </>
      )}

      {step === "confirmStart" && (
        <>
          <OdoConfirm title="출발 계기판" ai={ai} value={odo} setValue={setOdo} photo={trip.start_photo} takenAt={trip.photo_taken_at} showTaken={personal} />
          <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Field label="출발 일시"><input className="inp" type="datetime-local" value={form.start_at || ""} onChange={set("start_at")} /></Field>
            <Field label={personal ? "도착지" : "목적지"}><input className="inp" value={form.destination || ""} onChange={set("destination")} placeholder="예: (주)한화 아산" /></Field>
            {personal && (
              <>
                <Field label="경유지 (해당 시)"><input className="inp" value={form.via || ""} onChange={set("via")} /></Field>
                <Field label="업체명"><select className="inp" value={form.company || ""} onChange={set("company")}>
                  <option value="">선택</option>{lists.companies.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
                  <Field label="외근/출장"><select className="inp" value={form.trip_type || ""} onChange={set("trip_type")}>
                    {lists.trip_types.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></Field>
                  <Field label="계정과목"><select className="inp" value={form.account || ""} onChange={set("account")}>
                    {lists.accounts.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></Field>
                </div>
                {(lists.sub_accounts?.[form.account] || []).length > 0 && (
                  <Field label="세부 계정 (적요에 기록)"><select className="inp" value={form.sub_account || ""} onChange={set("sub_account")}>
                    <option value="">선택 안 함</option>{lists.sub_accounts[form.account].map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
                )}
                <Field label="업무 문서번호"><input className="inp" value={form.doc_no || ""} onChange={set("doc_no")} placeholder="예: 출장-2026-123" /></Field>
              </>
            )}
          </section>
        </>
      )}

      {step === "driving" && (
        <section className="glass">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><h2>운행 중</h2><span className="badge info">운행 중</span></div>
          <p style={{ margin: "12px 0 0" }}>{trip.plate} {trip.model}</p>
          <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>출발 ODO {fmt(trip.start_odo)} km · {trip.origin || "출발지"} → {trip.destination || "목적지 없음"}</p>
        </section>
      )}

      {step === "confirmEnd" && ai && (
        <>
          <OdoConfirm title="도착 계기판" ai={ai} value={odo} setValue={setOdo} photo={trip.end_photo} takenAt={trip.end_photo_taken_at} showTaken={personal} />
          <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Field label="도착 일시"><input className={`inp ${timeWrong ? "error" : ""}`} type="datetime-local" value={form.end_at || ""} onChange={set("end_at")} /></Field>
            {timeWrong && <p role="alert" className="badge bad" style={{ margin: 0 }}>도착 시각이 출발 시각보다 빨라요</p>}
            <div>
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 14 }}>{fmt(odo)} − {fmt(trip.start_odo)} =</p>
              <p style={{ margin: "4px 0 0", fontSize: 30, fontWeight: 600, color: distance != null && distance <= 0 ? "var(--bad-fg)" : "var(--brand)" }}>{fmt(distance)} km</p>
              {distance != null && distance < 0 && <span className="badge bad">도착 ODO가 출발보다 작아요 · 다시 확인해 주세요</span>}
              {distance === 0 && <span className="badge warn">운행거리가 0km예요 · 같은 사진인지 확인해 주세요</span>}
            </div>
          </section>
          <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <h2>{personal ? "경비" : "주유 (주유했을 때만)"}</h2>
            {personal ? (
              <>
                <Tabs value={manualFuel ? "m" : "a"} onChange={(k) => setManualFuel(k === "m")} items={[["a", `유류비 자동 (${rate}원/km)`], ["m", "유류비 직접 입력"]]} />
                {manualFuel ? <Money label="유류비" value={form.fuel_manual} onChange={set("fuel_manual")} />
                            : <p style={{ margin: 0 }}>유류환산 <b>{fmt(autoFuel)}원</b> <span style={{ color: "var(--text-muted)", fontSize: 14 }}>({fmt(Math.max(distance || 0, 0))}km × {rate}원)</span></p>}
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
                  <Money label="통행료" value={form.toll} onChange={set("toll")} />
                  <Money label="주차요금" value={form.parking} onChange={set("parking")} />
                  <Money label="일비" value={form.daily_allowance} onChange={set("daily_allowance")} />
                  <Money label="휴일 근무" value={form.holiday_pay} onChange={set("holiday_pay")} />
                  <Money label="기타" value={form.other_cost} onChange={set("other_cost")} />
                </div>
              </>
            ) : (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
                  <Field label="주유량 (ℓ)"><input className="inp num" inputMode="decimal" value={form.fuel_liter ?? ""} placeholder="0"
                    onChange={(e) => set("fuel_liter")(e.target.value === "" ? null : Math.max(0, Number(e.target.value.replace(/[^\d.]/g, ""))))} /></Field>
                  <Money label="주유 금액" value={form.fuel_amount} onChange={set("fuel_amount")} />
                </div>
                <Tabs value={form.card_type || "법인"} onChange={set("card_type")} items={[["법인", "법인카드"], ["개인", "개인카드"]]} />
              </>
            )}
          </section>
        </>
      )}

      {step === "saved" && (
        <section className="glass" style={{ textAlign: "center", display: "flex", flexDirection: "column", gap: 8, alignItems: "center" }}>
          <h2>저장했어요</h2>
          <p style={{ fontSize: 30, fontWeight: 600, color: "var(--brand)", margin: "4px 0" }}>{fmt(trip.distance)} km</p>
          {trip.fuel_cost != null && <p style={{ margin: 0 }}>유류비 {fmt(trip.fuel_cost)}원</p>}
          {trip.warnings?.length === 0 && <span className="badge ok">이상 없음 · 관리자 확인 대기</span>}
          {trip.warnings?.map((w) => <span key={w.code} className={`badge ${w.level}`}>{w.message}</span>)}
        </section>
      )}

      {error && <p role="alert" className="bad" style={{ padding: 12, borderRadius: 12, margin: 0 }}>{error}</p>}

      <div className="m-bottom"><div>
        {step !== "saved" && <PhotoPreview key={preview ? preview.name + preview.lastModified : "empty"} file={preview} />}
        {step === "start" && <PhotoButton label="출발 계기판 촬영 · 업로드" onPick={start} busy={busy} disabled={!vid || !user.user_name || myCars.some(v => String(v.id) === vid && v.repairing)} />}
        {step === "confirmStart" && <>
          <PhotoButton secondary label="다시 찍기" onPick={(f) => { reset(); start(f); }} busy={busy} />
          <button className="btn btn-p m-btn" disabled={busy || !odo} onClick={saveStart}>확인하고 운행 시작</button>
        </>}
        {step === "driving" && <PhotoButton label="도착 계기판 촬영 · 업로드" onPick={end} busy={busy} />}
        {step === "confirmEnd" && <>
          <PhotoButton secondary label="다시 찍기" onPick={end} busy={busy} />
          <button className="btn btn-p m-btn" disabled={busy || !odo} onClick={saveEnd}>확인하고 저장</button>
        </>}
        {step === "saved" && <button className="btn btn-s m-btn" onClick={reset}>새 운행</button>}
      </div></div>
    </div>
  );
}
