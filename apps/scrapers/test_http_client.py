from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import Mock, patch
from unittest import TestCase

from apps.scrapers.http_client import HttpClient, ScraperHttpError


class ParseRetryAfterTests(TestCase):
    def test_parses_delay_seconds(self) -> None:
        self.assertEqual(HttpClient._parse_retry_after("12"), 12)

    def test_parses_zero_delay(self) -> None:
        self.assertEqual(HttpClient._parse_retry_after("0"), 0)

    def test_rejects_negative_delay(self) -> None:
        self.assertIsNone(HttpClient._parse_retry_after("-1"))

    def test_parses_http_date(self) -> None:
        now = datetime(2026, 10, 23, 12, 0, 0, tzinfo=timezone.utc)
        retry_after = "Fri, 23 Oct 2026 12:00:05 GMT"

        self.assertEqual(HttpClient._parse_retry_after(retry_after, now=now), 5)

    def test_does_not_wait_for_past_http_date(self) -> None:
        now = datetime(2026, 10, 23, 12, 0, 10, tzinfo=timezone.utc)
        retry_after = "Fri, 23 Oct 2026 12:00:05 GMT"

        self.assertEqual(HttpClient._parse_retry_after(retry_after, now=now), 0)

    def test_ignores_invalid_header(self) -> None:
        self.assertIsNone(HttpClient._parse_retry_after("not-a-date"))
        self.assertIsNone(HttpClient._parse_retry_after("   "))
        self.assertIsNone(HttpClient._parse_retry_after(None))


class HttpClientRateLimitTests(TestCase):
    def test_does_not_retry_after_http_429(self) -> None:
        client = HttpClient.__new__(HttpClient)
        client._config = SimpleNamespace(
            max_attempts=4,
            request_timeout_seconds=25,
            source_config={},
        )
        client._session = Mock()
        client._session.get.return_value = SimpleNamespace(
            status_code=429,
            headers={"Retry-After": "60"},
        )

        with (
            patch("apps.scrapers.http_client.time.sleep") as sleep,
            self.assertRaisesRegex(ScraperHttpError, "stopping this source run"),
        ):
            client.get_text("https://example.test/doctors")

        self.assertEqual(client._session.get.call_count, 1)
        sleep.assert_not_called()
