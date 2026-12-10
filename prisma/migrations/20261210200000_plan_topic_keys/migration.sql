-- Study plans: a stable key for every topic (exam plan, X0 — owner 2026-12-10, D192).
--
-- A topic test and the question bank hang on the topic, but a copy's PlanItem.id is
-- new in every copy and a title may change with a template update. The templates now
-- give every topic a key («sdlc-stlc-agile»); assignPlan stores it in templateKey.
-- This migration gives the copies issued before it the same keys. Since the
-- 2026-11-16 migration every issued copy is exactly the current template of its
-- track, so a topic is found by its track, its module's title and its own title.
-- Only the new column changes: ids, ticks, notes and documents stay as they are.
-- The guard fails (and changes nothing) if a topic of these four tracks is left
-- without a key. A plan of any other track keeps NULL keys: it has no template, so it
-- has no bank, no test and no lock (D200).
-- The rows of _topic_key are also the register of issued keys: a key here is never
-- removed from its track's template or given to another topic (planTemplate.spec.ts).
-- A topic's key is unique in its plan: a topic test finds its topic by (plan, key).

BEGIN;

-- AlterTable
ALTER TABLE "PlanItem" ADD COLUMN "templateKey" TEXT;

CREATE TEMP TABLE _topic_key (
  track TEXT NOT NULL, module_title TEXT NOT NULL, topic_title TEXT NOT NULL, key TEXT NOT NULL,
  PRIMARY KEY (track, module_title, topic_title)
);
INSERT INTO _topic_key VALUES
('java', 'Модуль 1. Основи тестування + Java Basics (2-3 тижні)', 'Тема 1: SDLC, STLC, Agile, Scrum', 'sdlc-stlc-agile'),
('java', 'Модуль 1. Основи тестування + Java Basics (2-3 тижні)', 'Тема 2: Тест-кейси, баг-репорти, чеклісти', 'test-cases-bugs-checklists'),
('java', 'Модуль 1. Основи тестування + Java Basics (2-3 тижні)', 'Тема 3: Вступ до Java для тестувальників (базовий синтаксис)', 'java-syntax'),
('java', 'Модуль 1. Основи тестування + Java Basics (2-3 тижні)', 'Тема 4: Java для простих автоматизаційних сценаріїв', 'java-scripting'),
('java', 'Модуль 2: Тест-дизайн та Java для QA (2 тижні)', 'Тема 1: Техніки тест-дизайну', 'test-design-techniques'),
('java', 'Модуль 2: Тест-дизайн та Java для QA (2 тижні)', 'Тема 2: Поглиблена робота з тест-кейсами та тестовою документацією', 'test-documentation'),
('java', 'Модуль 2: Тест-дизайн та Java для QA (2 тижні)', 'Тема 3: Java — класи та ООП', 'java-oop'),
('java', 'Модуль 2: Тест-дизайн та Java для QA (2 тижні)', 'Тема 4: Java — колекції, винятки, lambda та Stream', 'java-collections'),
('java', 'Модуль 3: Web-основи + UI Automation — Selenium + TestNG (2 тижні)', 'Тема 1: Web-основи (мануально)', 'web-basics'),
('java', 'Модуль 3: Web-основи + UI Automation — Selenium + TestNG (2 тижні)', 'Тема 2: Selenium WebDriver, локатори та очікування', 'java-ui-driver-locators'),
('java', 'Модуль 3: Web-основи + UI Automation — Selenium + TestNG (2 тижні)', 'Тема 3: TestNG framework', 'java-test-framework'),
('java', 'Модуль 3: Web-основи + UI Automation — Selenium + TestNG (2 тижні)', 'Тема 4: Page Object Model та патерни', 'java-page-object-model'),
('java', 'Модуль 3: Web-основи + UI Automation — Selenium + TestNG (2 тижні)', 'Тема 5: Selenide та стабільність тестів (Optional)', 'java-ui-stability'),
('java', 'Модуль 3: Web-основи + UI Automation — Selenium + TestNG (2 тижні)', 'Тема 6: Власні автотести (міні-проєкт) (Optional)', 'java-ui-mini-project'),
('java', 'Модуль 4: API Testing — Postman + RestAssured (2 тижні)', 'Тема 1: Введення в API', 'api-intro'),
('java', 'Модуль 4: API Testing — Postman + RestAssured (2 тижні)', 'Тема 2: Ручне тестування API (Postman)', 'api-postman'),
('java', 'Модуль 4: API Testing — Postman + RestAssured (2 тижні)', 'Тема 3: Автоматизація API-тестів (RestAssured)', 'java-api-automation'),
('java', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 1: GitHub Actions', 'ci-github-actions'),
('java', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 2: Репортинг (Allure Reports)', 'java-test-reporting'),
('java', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 3: Git поглиблено (Optional)', 'git-advanced'),
('java', 'Модуль 6: Основи баз даних', 'Тема 0: Базові знання про БД', 'db-basics'),
('java', 'Модуль 6: Основи баз даних', 'Тема 1: SQL-запити (SELECT, INSERT)', 'sql-select-insert'),
('java', 'Модуль 6: Основи баз даних', 'Тема 2: Оновлення та видалення (UPDATE, DELETE)', 'sql-update-delete'),
('java', 'Модуль 6: Основи баз даних', 'Тема 3: Пошук та фільтрація', 'sql-filtering'),
('java', 'Модуль 6: Основи баз даних', 'Тема 4: Агрегація та групування', 'sql-aggregation'),
('java', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 0: Базові знання про мобільне тестування', 'mobile-basics'),
('java', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 1: Інструменти та середовища тестування', 'mobile-tools'),
('java', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 2: Автоматизація мобільного тестування', 'java-mobile-automation'),
('java', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 3: Charles — перехоплення HTTP/HTTPS трафіку', 'charles-proxy'),
('java', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 1: Що таке AI і LLM (базові поняття)', 'ai-llm-basics'),
('java', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 2: Як спілкуватись з AI (промпти)', 'ai-prompting'),
('java', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 3: AI у роботі QA', 'ai-in-qa'),
('java', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 4: Агенти, tools і MCP', 'ai-agents-mcp'),
('java', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 5: Skills, субагенти та інструкції проєкту', 'ai-skills-subagents'),
('java', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 6: Безпека і етика використання AI', 'ai-safety-ethics'),
('java', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 1: Резюме', 'career-resume'),
('java', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 2: Легенда кандидата', 'career-legend'),
('java', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 3: Тестові співбесіди', 'career-mock-interviews'),
('java', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 4: Профіль в LinkedIn та Djinni', 'career-linkedin-djinni'),
('javascript', 'Модуль 1. Основи тестування + JavaScript Basics (2-3 тижні)', 'Тема 1: SDLC, STLC, Agile, Scrum', 'sdlc-stlc-agile'),
('javascript', 'Модуль 1. Основи тестування + JavaScript Basics (2-3 тижні)', 'Тема 2: Тест-кейси, баг-репорти, чеклісти', 'test-cases-bugs-checklists'),
('javascript', 'Модуль 1. Основи тестування + JavaScript Basics (2-3 тижні)', 'Тема 3: Вступ до JavaScript для тестувальників (базовий синтаксис)', 'javascript-syntax'),
('javascript', 'Модуль 1. Основи тестування + JavaScript Basics (2-3 тижні)', 'Тема 4: JavaScript для простих автоматизаційних сценаріїв', 'javascript-scripting'),
('javascript', 'Модуль 2: Тест-дизайн та JavaScript для QA (2 тижні)', 'Тема 1: Техніки тест-дизайну', 'test-design-techniques'),
('javascript', 'Модуль 2: Тест-дизайн та JavaScript для QA (2 тижні)', 'Тема 2: Поглиблена робота з тест-кейсами та тестовою документацією', 'test-documentation'),
('javascript', 'Модуль 2: Тест-дизайн та JavaScript для QA (2 тижні)', 'Тема 3: JavaScript — класи та ООП', 'javascript-oop'),
('javascript', 'Модуль 2: Тест-дизайн та JavaScript для QA (2 тижні)', 'Тема 4: JavaScript — колекції, помилки та async/await', 'javascript-collections'),
('javascript', 'Модуль 3: Web-основи + UI Automation — Playwright (2 тижні)', 'Тема 1: Web-основи (мануально)', 'web-basics'),
('javascript', 'Модуль 3: Web-основи + UI Automation — Playwright (2 тижні)', 'Тема 2: Playwright — запуск, локатори та автоочікування', 'javascript-ui-driver-locators'),
('javascript', 'Модуль 3: Web-основи + UI Automation — Playwright (2 тижні)', 'Тема 3: Playwright Test — тест-раннер і перевірки', 'javascript-test-framework'),
('javascript', 'Модуль 3: Web-основи + UI Automation — Playwright (2 тижні)', 'Тема 4: Page Object Model та патерни', 'javascript-page-object-model'),
('javascript', 'Модуль 3: Web-основи + UI Automation — Playwright (2 тижні)', 'Тема 5: Стабільність тестів і Trace Viewer (Optional)', 'javascript-ui-stability'),
('javascript', 'Модуль 3: Web-основи + UI Automation — Playwright (2 тижні)', 'Тема 6: Власні автотести (міні-проєкт) (Optional)', 'javascript-ui-mini-project'),
('javascript', 'Модуль 4: API Testing — Postman + Playwright API (2 тижні)', 'Тема 1: Введення в API', 'api-intro'),
('javascript', 'Модуль 4: API Testing — Postman + Playwright API (2 тижні)', 'Тема 2: Ручне тестування API (Postman)', 'api-postman'),
('javascript', 'Модуль 4: API Testing — Postman + Playwright API (2 тижні)', 'Тема 3: Автоматизація API-тестів (Playwright API)', 'javascript-api-automation'),
('javascript', 'Модуль 4: API Testing — Postman + Playwright API (2 тижні)', 'Тема 4: Мокування API (WireMock) (Optional)', 'api-mocking'),
('javascript', 'Модуль 4: API Testing — Postman + Playwright API (2 тижні)', 'Тема 5: Брокери повідомлень і Kafka (основи) (Optional)', 'message-brokers-kafka'),
('javascript', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 1: GitHub Actions', 'ci-github-actions'),
('javascript', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 2: Репортинг (HTML-звіт Playwright і Allure)', 'javascript-test-reporting'),
('javascript', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 3: Git поглиблено (Optional)', 'git-advanced'),
('javascript', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 4: Docker: основи (Optional)', 'docker-basics'),
('javascript', 'Модуль 6: Основи баз даних', 'Тема 0: Базові знання про БД', 'db-basics'),
('javascript', 'Модуль 6: Основи баз даних', 'Тема 1: SQL-запити (SELECT, INSERT)', 'sql-select-insert'),
('javascript', 'Модуль 6: Основи баз даних', 'Тема 2: Оновлення та видалення (UPDATE, DELETE)', 'sql-update-delete'),
('javascript', 'Модуль 6: Основи баз даних', 'Тема 3: Пошук та фільтрація', 'sql-filtering'),
('javascript', 'Модуль 6: Основи баз даних', 'Тема 4: Агрегація та групування', 'sql-aggregation'),
('javascript', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 0: Базові знання про мобільне тестування', 'mobile-basics'),
('javascript', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 1: Інструменти та середовища тестування', 'mobile-tools'),
('javascript', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 2: Автоматизація мобільного тестування', 'javascript-mobile-automation'),
('javascript', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 3: Charles — перехоплення HTTP/HTTPS трафіку', 'charles-proxy'),
('javascript', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 1: Що таке AI і LLM (базові поняття)', 'ai-llm-basics'),
('javascript', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 2: Як спілкуватись з AI (промпти)', 'ai-prompting'),
('javascript', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 3: AI у роботі QA', 'ai-in-qa'),
('javascript', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 4: Агенти, tools і MCP', 'ai-agents-mcp'),
('javascript', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 5: Skills, субагенти та інструкції проєкту', 'ai-skills-subagents'),
('javascript', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 6: Безпека і етика використання AI', 'ai-safety-ethics'),
('javascript', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 1: Резюме', 'career-resume'),
('javascript', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 2: Легенда кандидата', 'career-legend'),
('javascript', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 3: Тестові співбесіди', 'career-mock-interviews'),
('javascript', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 4: Профіль в LinkedIn та Djinni', 'career-linkedin-djinni'),
('python', 'Модуль 1. Основи тестування + Python Basics (2-3 тижні)', 'Тема 1: SDLC, STLC, Agile, Scrum', 'sdlc-stlc-agile'),
('python', 'Модуль 1. Основи тестування + Python Basics (2-3 тижні)', 'Тема 2: Тест-кейси, баг-репорти, чеклісти', 'test-cases-bugs-checklists'),
('python', 'Модуль 1. Основи тестування + Python Basics (2-3 тижні)', 'Тема 3: Вступ до Python для тестувальників (базовий синтаксис)', 'python-syntax'),
('python', 'Модуль 1. Основи тестування + Python Basics (2-3 тижні)', 'Тема 4: Python для простих автоматизаційних сценаріїв', 'python-scripting'),
('python', 'Модуль 2: Тест-дизайн та Python для QA (2 тижні)', 'Тема 1: Техніки тест-дизайну', 'test-design-techniques'),
('python', 'Модуль 2: Тест-дизайн та Python для QA (2 тижні)', 'Тема 2: Поглиблена робота з тест-кейсами та тестовою документацією', 'test-documentation'),
('python', 'Модуль 2: Тест-дизайн та Python для QA (2 тижні)', 'Тема 3: Python — класи та ООП', 'python-oop'),
('python', 'Модуль 2: Тест-дизайн та Python для QA (2 тижні)', 'Тема 4: Python — колекції, винятки та comprehensions', 'python-collections'),
('python', 'Модуль 3: Web-основи + UI Automation — Selenium + PyTest (2 тижні)', 'Тема 1: Web-основи (мануально)', 'web-basics'),
('python', 'Модуль 3: Web-основи + UI Automation — Selenium + PyTest (2 тижні)', 'Тема 2: Selenium WebDriver, локатори та очікування', 'python-ui-driver-locators'),
('python', 'Модуль 3: Web-основи + UI Automation — Selenium + PyTest (2 тижні)', 'Тема 3: PyTest framework', 'python-test-framework'),
('python', 'Модуль 3: Web-основи + UI Automation — Selenium + PyTest (2 тижні)', 'Тема 4: Page Object Model та патерни', 'python-page-object-model'),
('python', 'Модуль 3: Web-основи + UI Automation — Selenium + PyTest (2 тижні)', 'Тема 5: Selene та стабільність тестів (Optional)', 'python-ui-stability'),
('python', 'Модуль 3: Web-основи + UI Automation — Selenium + PyTest (2 тижні)', 'Тема 6: Власні автотести (міні-проєкт) (Optional)', 'python-ui-mini-project'),
('python', 'Модуль 4: API Testing — Postman + requests (2 тижні)', 'Тема 1: Введення в API', 'api-intro'),
('python', 'Модуль 4: API Testing — Postman + requests (2 тижні)', 'Тема 2: Ручне тестування API (Postman)', 'api-postman'),
('python', 'Модуль 4: API Testing — Postman + requests (2 тижні)', 'Тема 3: Автоматизація API-тестів (requests + PyTest)', 'python-api-automation'),
('python', 'Модуль 4: API Testing — Postman + requests (2 тижні)', 'Тема 4: Мокування API (WireMock) (Optional)', 'api-mocking'),
('python', 'Модуль 4: API Testing — Postman + requests (2 тижні)', 'Тема 5: Брокери повідомлень і Kafka (основи) (Optional)', 'message-brokers-kafka'),
('python', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 1: GitHub Actions', 'ci-github-actions'),
('python', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 2: Репортинг (Allure Reports)', 'python-test-reporting'),
('python', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 3: Git поглиблено (Optional)', 'git-advanced'),
('python', 'Модуль 5: CI/CD — GitHub Actions та репортинг (1 тиждень)', 'Тема 4: Docker: основи (Optional)', 'docker-basics'),
('python', 'Модуль 6: Основи баз даних', 'Тема 0: Базові знання про БД', 'db-basics'),
('python', 'Модуль 6: Основи баз даних', 'Тема 1: SQL-запити (SELECT, INSERT)', 'sql-select-insert'),
('python', 'Модуль 6: Основи баз даних', 'Тема 2: Оновлення та видалення (UPDATE, DELETE)', 'sql-update-delete'),
('python', 'Модуль 6: Основи баз даних', 'Тема 3: Пошук та фільтрація', 'sql-filtering'),
('python', 'Модуль 6: Основи баз даних', 'Тема 4: Агрегація та групування', 'sql-aggregation'),
('python', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 0: Базові знання про мобільне тестування', 'mobile-basics'),
('python', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 1: Інструменти та середовища тестування', 'mobile-tools'),
('python', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 2: Автоматизація мобільного тестування', 'python-mobile-automation'),
('python', 'Модуль 7: Мобільне тестування + Charles (1 тиждень)', 'Тема 3: Charles — перехоплення HTTP/HTTPS трафіку', 'charles-proxy'),
('python', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 1: Що таке AI і LLM (базові поняття)', 'ai-llm-basics'),
('python', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 2: Як спілкуватись з AI (промпти)', 'ai-prompting'),
('python', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 3: AI у роботі QA', 'ai-in-qa'),
('python', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 4: Агенти, tools і MCP', 'ai-agents-mcp'),
('python', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 5: Skills, субагенти та інструкції проєкту', 'ai-skills-subagents'),
('python', 'Модуль 8: AI для QA — від основ до агентів (Optional)', 'Тема 6: Безпека і етика використання AI', 'ai-safety-ethics'),
('python', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 1: Резюме', 'career-resume'),
('python', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 2: Легенда кандидата', 'career-legend'),
('python', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 3: Тестові співбесіди', 'career-mock-interviews'),
('python', 'Модуль 9: Підготовка резюме, легенди та тестові співбесіди', 'Тема 4: Профіль в LinkedIn та Djinni', 'career-linkedin-djinni'),
('manual', 'Модуль 1. Основи тестування (2 тижні)', 'Тема 1: SDLC, STLC, Agile, Scrum', 'sdlc-stlc-agile'),
('manual', 'Модуль 1. Основи тестування (2 тижні)', 'Тема 2: Тест-кейси, баг-репорти, чеклісти', 'test-cases-bugs-checklists'),
('manual', 'Модуль 1. Основи тестування (2 тижні)', 'Тема 3: Типи тестування та звітність', 'testing-types-reporting'),
('manual', 'Модуль 2: Тест-дизайн та тестова документація (2 тижні)', 'Тема 1: Техніки тест-дизайну', 'test-design-techniques'),
('manual', 'Модуль 2: Тест-дизайн та тестова документація (2 тижні)', 'Тема 2: Поглиблена робота з тест-кейсами та тестовою документацією', 'test-documentation'),
('manual', 'Модуль 3: Web-основи (1 тиждень)', 'Тема 1: Web-основи (мануально)', 'web-basics'),
('manual', 'Модуль 4: API Testing — Postman (2 тижні)', 'Тема 1: Введення в API', 'api-intro'),
('manual', 'Модуль 4: API Testing — Postman (2 тижні)', 'Тема 2: Ручне тестування API (Postman)', 'api-postman'),
('manual', 'Модуль 4: API Testing — Postman (2 тижні)', 'Тема 3: Swagger/OpenAPI і тест-дизайн для API', 'api-swagger-test-design'),
('manual', 'Модуль 4: API Testing — Postman (2 тижні)', 'Тема 4: Мокування API (WireMock) (Optional)', 'api-mocking'),
('manual', 'Модуль 4: API Testing — Postman (2 тижні)', 'Тема 5: Брокери повідомлень і Kafka (основи) (Optional)', 'message-brokers-kafka'),
('manual', 'Модуль 5: Основи баз даних', 'Тема 0: Базові знання про БД', 'db-basics'),
('manual', 'Модуль 5: Основи баз даних', 'Тема 1: SQL-запити (SELECT, INSERT)', 'sql-select-insert'),
('manual', 'Модуль 5: Основи баз даних', 'Тема 2: Оновлення та видалення (UPDATE, DELETE)', 'sql-update-delete'),
('manual', 'Модуль 5: Основи баз даних', 'Тема 3: Пошук та фільтрація', 'sql-filtering'),
('manual', 'Модуль 5: Основи баз даних', 'Тема 4: Агрегація та групування', 'sql-aggregation'),
('manual', 'Модуль 6: Мобільне тестування + Charles (1 тиждень)', 'Тема 0: Базові знання про мобільне тестування', 'mobile-basics'),
('manual', 'Модуль 6: Мобільне тестування + Charles (1 тиждень)', 'Тема 1: Інструменти та середовища тестування', 'mobile-tools'),
('manual', 'Модуль 6: Мобільне тестування + Charles (1 тиждень)', 'Тема 2: Charles — перехоплення HTTP/HTTPS трафіку', 'charles-proxy'),
('manual', 'Модуль 7: AI для QA — від основ до агентів (Optional)', 'Тема 1: Що таке AI і LLM (базові поняття)', 'ai-llm-basics'),
('manual', 'Модуль 7: AI для QA — від основ до агентів (Optional)', 'Тема 2: Як спілкуватись з AI (промпти)', 'ai-prompting'),
('manual', 'Модуль 7: AI для QA — від основ до агентів (Optional)', 'Тема 3: AI у роботі QA', 'ai-in-qa'),
('manual', 'Модуль 7: AI для QA — від основ до агентів (Optional)', 'Тема 4: Агенти, tools і MCP', 'ai-agents-mcp'),
('manual', 'Модуль 7: AI для QA — від основ до агентів (Optional)', 'Тема 5: Skills, субагенти та інструкції проєкту', 'ai-skills-subagents'),
('manual', 'Модуль 7: AI для QA — від основ до агентів (Optional)', 'Тема 6: Безпека і етика використання AI', 'ai-safety-ethics'),
('manual', 'Модуль 8: Підготовка резюме, легенди та тестові співбесіди', 'Тема 1: Резюме', 'career-resume'),
('manual', 'Модуль 8: Підготовка резюме, легенди та тестові співбесіди', 'Тема 2: Легенда кандидата', 'career-legend'),
('manual', 'Модуль 8: Підготовка резюме, легенди та тестові співбесіди', 'Тема 3: Тестові співбесіди', 'career-mock-interviews'),
('manual', 'Модуль 8: Підготовка резюме, легенди та тестові співбесіди', 'Тема 4: Профіль в LinkedIn та Djinni', 'career-linkedin-djinni');

UPDATE "PlanItem" SET "templateKey" = (
  SELECT k.key
  FROM _topic_key k
  JOIN "Plan" p ON p.id = "PlanItem"."planId" AND p.track = k.track
  JOIN "PlanItem" m ON m.id = "PlanItem"."parentId" AND m.kind = 'module' AND m.title = k.module_title
  WHERE k.topic_title = "PlanItem".title
)
WHERE kind = 'topic';

CREATE TEMP TABLE _topic_key_guard (what TEXT NOT NULL, n INTEGER NOT NULL CHECK (n = 0));
INSERT INTO _topic_key_guard
SELECT 'a topic of a known track has no key', count(*)
FROM "PlanItem" i JOIN "Plan" p ON p.id = i."planId"
WHERE i.kind = 'topic' AND i."templateKey" IS NULL AND p.track IN ('java', 'javascript', 'python', 'manual');

-- CreateIndex
CREATE UNIQUE INDEX "PlanItem_planId_templateKey_key" ON "PlanItem"("planId", "templateKey");

DROP TABLE _topic_key_guard;
DROP TABLE _topic_key;

COMMIT;
