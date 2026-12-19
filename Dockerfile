# 배포용: 웹(React) 빌드 + API(FastAPI)를 컨테이너 하나, 주소 하나로. [담당: A]
# 로컬 확인: docker build -t carlog . ; docker run -p 8000:8000 --env-file .env carlog  → http://localhost:8000

FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 WEB_DIST=/app/web/dist
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt
COPY backend/ ./
COPY --from=web /web/dist /app/web/dist
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.serve:app --host 0.0.0.0 --port ${PORT:-8000}"]
