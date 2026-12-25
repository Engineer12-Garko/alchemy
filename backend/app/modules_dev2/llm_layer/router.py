from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api/v2/llm", tags=["LLM Engine"])


@router.post("/generate")
def generate_ai_response():
    raise HTTPException(
        status_code=410,
        detail={
            "message": "The legacy LLM endpoint has been retired.",
            "replacement": "/api/tutor/chat",
        },
    )
