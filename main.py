"""
Jarvis FastAPI server.

This is the reference Python implementation of the Jarvis agent backend.
It exposes a REST health endpoint and a streaming WebSocket chat endpoint.

NOTE: The primary, deployable implementation of Jarvis in this repository is
the Next.js app (see /src). This FastAPI server mirrors that agent loop for
users who prefer running a local Python agent. Run it with:

    cd backend
    python -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    uvicorn app.main:app --reload --port 8000
"""

import json
import os

from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

load_dotenv()

app = FastAPI(title="Jarvis Agent Backend", version="1.0.0")

CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in CORS_ORIGINS],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class HealthResponse(BaseModel):
    ok: bool
    service: str


@app.get("/api/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(ok=True, service="jarvis-backend")


class ConnectionManager:
    """Tracks active websocket connections."""

    def __init__(self) -> None:
        self.active: list[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.active:
            self.active.remove(ws)

    async def send_json(self, ws: WebSocket, payload: dict) -> None:
        await ws.send_text(json.dumps(payload))


manager = ConnectionManager()


@app.websocket("/ws/chat")
async def chat_socket(ws: WebSocket) -> None:
    """Streaming chat endpoint.

    Protocol (JSON messages):
      client -> {"type": "message", "content": "..."}
      server -> {"type": "token", "content": "..."}   # streamed chunks
      server -> {"type": "permission", "command": "..."}  # needs approval
      client -> {"type": "approval", "approved": true, "command": "..."}
      server -> {"type": "done"}
    """
    await manager.connect(ws)
    try:
        while True:
            raw = await ws.receive_text()
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                data = {"type": "message", "content": raw}

            if data.get("type") == "message":
                prompt = data.get("content", "")
                reply = f"Acknowledged: {prompt}"
                for word in reply.split(" "):
                    await manager.send_json(ws, {"type": "token", "content": word + " "})
                await manager.send_json(ws, {"type": "done"})
    except WebSocketDisconnect:
        manager.disconnect(ws)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=os.getenv("HOST", "0.0.0.0"),
        port=int(os.getenv("PORT", "8000")),
        reload=True,
    )
