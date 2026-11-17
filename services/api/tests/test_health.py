import asyncio

from httpx import ASGITransport, AsyncClient

from spotr.main import app


def test_health_is_available_without_external_services() -> None:
    async def check() -> None:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.get("/health")
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}

    asyncio.run(check())
