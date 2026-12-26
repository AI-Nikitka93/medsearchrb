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


class BaseScraperDescriptionTests(TestCase):
    def test_extracts_offer_terms_and_filters_cta_noise(self) -> None:
        scraper = make_scraper()
        html = """
        <article>
          <h1>Скидка 20% на УЗИ брюшной полости</h1>
          <p>Скидка 20% на УЗИ брюшной полости</p>
          <p>Записаться на прием онлайн</p>
          <p>Акция действует для всех пациентов при первичной записи до 31 января 2027 года.</p>
          <p>Стоимость обследования со скидкой составляет 64 BYN вместо 80 BYN, заключение врача входит в приём.</p>
          <p>Политика конфиденциальности и файлы cookie.</p>
        </article>
        """
        soup = scraper.soup(html)
        article = soup.select_one("article")
        desc = scraper.extract_promotion_description(
            article,
            article.get_text(" ", strip=True),
            title="Скидка 20% на УЗИ брюшной полости",
        )
        self.assertIsNotNone(desc)
        self.assertGreaterEqual(len(desc), 80)
        self.assertIn("64 BYN", desc)
        self.assertIn("31 января 2027", desc)
        self.assertNotIn("cookie", desc.lower())
        self.assertNotIn("записаться", desc.lower())

    def test_falls_back_to_content_text_without_paragraphs(self) -> None:
        scraper = make_scraper()
        html = "<div>Скидка 15% на консультацию кардиолога и ЭКГ с расшифровкой при обращении в любой филиал клиники в Минске.</div>"
        node = scraper.soup(html).select_one("div")
        desc = scraper.extract_promotion_description(node, node.get_text(" ", strip=True))
        self.assertIsNotNone(desc)
        self.assertIn("15%", desc)

    def test_returns_none_for_nav_only_or_empty_text(self) -> None:
        scraper = make_scraper()
        node = scraper.soup("<div><p>Все акции</p><p>Записаться на приём</p></div>")
        self.assertIsNone(scraper.extract_promotion_description(node, "Все акции"))
        self.assertIsNone(scraper.extract_promotion_description(None, ""))

    def test_ignores_header_nav_links_and_nested_wrapper_duplication(self) -> None:
        scraper = make_scraper()
        html = """
        <html><body>
          <header><nav><ul>
            <li><a href="/uzi">УЗИ щитовидной железы и органов брюшной полости</a></li>
            <li><a href="/mrt">МРТ обследование всего организма в Минске</a></li>
          </ul></nav></header>
          <div class="detail-text">
            <p>Скидка 25% на комплексное обследование сердца и сосудов при записи в будние дни до 31 января 2027 года.</p>
            <p>Стоимость комплекса составляет 120 BYN вместо 160 BYN включая консультацию кардиолога.</p>
          </div>
          <footer><p>Все права защищены. Политика конфиденциальности и файлы cookie.</p></footer>
        </body></html>
        """
        soup = scraper.soup(html)
        desc = scraper.extract_promotion_description(soup, soup.get_text(" ", strip=True))
        self.assertIsNotNone(desc)
        self.assertIn("120 BYN", desc)
        self.assertNotIn("МРТ обследование", desc)
        self.assertEqual(desc.count("120 BYN"), 1)

    def test_trims_at_sentence_or_word_boundary(self) -> None:
        scraper = make_scraper()
        text = (
            "В медицинском центре действует скидка 20% на первичную консультацию врача и диагностику. "
            "Стоимость услуги для граждан РБ составляет 35 BYN вместо 44 BYN при записи до конца месяца. "
            "Дополнительное предложение распространяется на повторный прием специалиста."
        )
        node = scraper.soup(f"<article><p>{text}</p></article>").select_one("article")
        desc = scraper.extract_promotion_description(node, text, max_length=200)
        self.assertIsNotNone(desc)
        self.assertLessEqual(len(desc), 200)
        self.assertTrue(desc.endswith("."))

    def test_preserves_share_detail_wrapper_and_pads_short_priority_fragment(self) -> None:
        scraper = make_scraper()
        html = """
        <html><body>
          <div class="share-detail">
            <p>Скидка 15% на приём</p>
            <p>Предложение действует в будние дни для новых пациентов центра в Минске.</p>
          </div>
          <div class="cookie-banner"><p>Мы используем cookie, телефон +375 29 999 88 77.</p></div>
        </body></html>
        """
        soup = scraper.soup(html)
        desc = scraper.extract_promotion_description(soup, soup.get_text(" ", strip=True))
        self.assertIsNotNone(desc)
        self.assertIn("Скидка 15% на приём", desc)
        self.assertIn("для новых пациентов", desc)
        self.assertNotIn("999", desc)

    def test_keeps_long_paragraph_and_strips_chrome_in_fallback(self) -> None:
        scraper = make_scraper()
        long_p = (
            "В медицинском центре действует специальное предложение на комплексное обследование сердца, "
            "включающее консультацию кардиолога высшей категории, расшифровку электрокардиограммы и "
            "ультразвуковое исследование сосудов шеи на аппарате экспертного класса. "
            "Стоимость пакета услуг снижена с 240 BYN до 180 BYN при предварительном бронировании "
            "на утренние часы с понедельника по пятницу включительно."
        )
        html = f"""
        <html><body>
          <div class="callback-popup">Обратный звонок +375 17 111 22 33</div>
          <div class="offer-body">{long_p}</div>
          <div class="cookie">Файлы cookie 12345</div>
        </body></html>
        """
        soup = scraper.soup(html)
        desc = scraper.extract_promotion_description(soup, soup.get_text(" ", strip=True))
        self.assertIsNotNone(desc)
        self.assertIn("180 BYN", desc)
        self.assertNotIn("111", desc)
        self.assertNotIn("12345", desc)
