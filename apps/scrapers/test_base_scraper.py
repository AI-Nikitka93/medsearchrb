from __future__ import annotations

from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import Mock, patch

from apps.scrapers.scrapers.base import BaseScraper


class DummyScraper(BaseScraper):
    source_name = "test"
    base_url = "https://example.test"

    def collect(self):
        return self.empty_batch()


def make_scraper() -> DummyScraper:
    config = SimpleNamespace(
        source_config={"test": {}},
        min_delay_seconds=2.2,
        max_delay_seconds=4.8,
        request_timeout_seconds=10,
        user_agent="MedsearchRB-Test/1.0",
    )
    return DummyScraper(client=SimpleNamespace(sleep_with_jitter=Mock()), config=config)


class BaseScraperPolitenessTests(TestCase):
    def test_allowed_scrape_waits_after_robots_check_before_collecting(self) -> None:
        scraper = make_scraper()
        events: list[str] = []

        with (
            patch.object(scraper, "robots_allows", side_effect=lambda: events.append("robots") or True),
            patch.object(scraper, "polite_sleep", side_effect=lambda: events.append("delay")),
            patch.object(
                scraper,
                "collect",
                side_effect=lambda: events.append("collect") or scraper.empty_batch(),
            ),
        ):
            batch = scraper.scrape()

        self.assertEqual(events, ["robots", "delay", "collect"])
        self.assertEqual(batch.report.status, "ok")

    def test_disallowed_robots_skips_delay_and_content_collection(self) -> None:
        scraper = make_scraper()

        with (
            patch.object(scraper, "robots_allows", return_value=False),
            patch.object(scraper, "polite_sleep") as delay,
            patch.object(scraper, "collect") as collect,
        ):
            batch = scraper.scrape()

        delay.assert_not_called()
        collect.assert_not_called()
        self.assertEqual(batch.report.status, "skipped_by_robots")

    def test_robots_crawl_delay_is_saved_for_polite_sleep(self) -> None:
        scraper = make_scraper()
        parser = Mock()
        parser.crawl_delay.return_value = 10
        parser.can_fetch.return_value = True

        with patch("apps.scrapers.scrapers.base.urllib.robotparser.RobotFileParser", return_value=parser):
            self.assertTrue(scraper.robots_allows())

        with patch("apps.scrapers.scrapers.base.time.sleep") as sleep:
            scraper.polite_sleep()

        sleep.assert_called_once_with(10.0)
