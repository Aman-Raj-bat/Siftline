"""REST endpoints, one module per feature. Handlers validate, call a service, and return."""

from fastapi import APIRouter

from app.api import ai, content, dashboard, research, settings, sources, system, trends

api_router = APIRouter(prefix="/api")
for module in (dashboard, sources, content, research, trends, ai, settings, system):
    api_router.include_router(module.router)
