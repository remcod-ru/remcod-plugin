# ГЕНПОДРЯД (General Contracting) — подключение AI-клиентов

Продукт: ГЕНПОДРЯД / General Contracting. Разработчик: REMCOD (ИП Волков Виталий Викторович). Сайт: https://buildgen.ru. Приложение: https://app.buildgen.ru. Единственный OAuth MCP endpoint: https://app.buildgen.ru/api/mcp. Идентификаторы remcod, remcod@remcod, remcod-* и имена серверных инструментов сохранены. Старое название пакета не означает другую компанию. Существующие соединения не удалять и не создавать дубль без необходимости.

## ChatGPT и Codex

В ChatGPT Web: Plugins → плюс → Add custom MCP server. Имя ГЕНПОДРЯД, URL из заголовка, OAuth; выбрать нужную организацию. Для текущего сервера использовать автоматическую регистрацию DCR, если клиент предлагает выбор. CIMD включать только после подтверждения в метаданных сервера. Пакет ZIP с Agent Skills и аккаунтный MCP-коннектор — разные уровни; локальные навыки не появляются автоматически в MCP-only подключении. Существующий App-backed plugin не заменять произвольным app_id.

Codex: установить весь пакет из Git marketplace (см. README), либо только MCP командой:

```bash
codex mcp add remcod --url https://app.buildgen.ru/api/mcp
codex mcp list
```

OAuth выполнять штатным интерфейсом клиента. Документация: https://developers.openai.com/plugins/build/auth и https://developers.openai.com/learn/docs-mcp.

## Claude / Claude Code / Cowork

Claude Web/Desktop/Cowork: Customize → Connectors → Add → Custom → Web; название ГЕНПОДРЯД, remote URL, OAuth; если требуется выбор регистрации, Register automatically (DCR). Claude Code — marketplace из README или:

```bash
claude mcp add --transport http remcod https://app.buildgen.ru/api/mcp
```

Затем /mcp для входа. Не настраивать одновременно отдельный MCP и тот же MCP из плагина, если это создаёт дубли инструментов. Ссылки: https://code.claude.com/docs/en/mcp и https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities.

## Grok

В https://grok.com/connectors выбрать New Connector → Custom, имя ГЕНПОДРЯД, URL из заголовка и выполнить доступную авторизацию. Поддержка custom MCP документирована; реальное OAuth-подключение General Contracting ещё не подтверждено. В xAI/SpaceXSI API remote MCP принимает server_url и server_label; OAuth access token получает и безопасно передаёт вызывающее приложение, а не файл конфигурации. Ограничить tools allowlist для чтения; для записи сохранить явное подтверждение на стороне приложения. Документация: https://docs.x.ai/grok/connectors и https://docs.x.ai/developers/tools/remote-mcp.

## Cursor и Grok Build

Cursor документирует поддержку Agent Plugins. Для локальной установки извлечь весь каталог remcod из ZIP (plugin.json, mcp.json, skills/, helpers/) в ~/.cursor/plugins/local/remcod и перезапустить IDE. Не копировать только skills, иначе относительные пути к helpers будут потеряны. Для MCP-only использовать настройки IDE или объединить существующий mcp.json со следующим фрагментом, не перезаписывая другие серверы:

```json
{"mcpServers":{"remcod":{"url":"https://app.buildgen.ru/api/mcp"}}}
```

Авторизацию выполнить в клиенте. Документация: https://prod.cursor.com/docs/reference/plugins и https://cursor.com/docs/mcp. Для Grok Build проверить поддержку локального формата в установленной версии; при MCP-only навыки не гарантированы.

## DeepSeek Harness

Для конфигурации со штатными Authorization, WebServer и credentials provider:

```yaml
- id: mcp-remcod
  name: '@deepseek-ai/dsh-mcp-client'
  inject: [credentials]
  config:
    serverName: remcod
    transport: streamable-http
    url: https://app.buildgen.ru/api/mcp
    oauth:
      credentialKey: mcp-client/remcod
    toolLoading: on-demand
```

Выполнить авторизацию в MCP manager; запись сама не запускает OAuth. Проверить версию клиента. Документация: https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/mcp/mcp-client/README.md.

## Битрикс24 Коворк/Код и MCP Hub

В десктопном Коворк/Код: Настройки → Расширения → (+) MCP → Удаленный (URL); название ГЕНПОДРЯД, URL из заголовка, включить OAuth; войти под своей учётной записью. MCP Hub портала: отдельная интеграция, доступ и размещение зависят от тарифа и настроек администратора. Не путать исходящее подключение Генподряд с MCP-сервером самого Битрикс24. Документация: https://helpdesk.bitrix24.ru/open/29122946/ и https://helpdesk.bitrix24.ru/open/28719662/. Публикация коннектора в каталоге Битрикс24 не выполнена.

## Другие агенты и Yandex AI Studio

Использовать только поддерживаемые клиентом remote MCP и OAuth. Если клиент поддерживает только вручную введённый токен, не подменять его общим ключом администратора; требуется отдельная безопасная интеграция с индивидуальной авторизацией. Документация Yandex AI Studio описывает подключение Streamable HTTP с токеном; автоматическая совместимость OAuth Генподряд не подтверждена.

## Сеть и проверка

Использовать HTTPS-домены, а не IP. На 01.12.2026 публичные A records buildgen.ru и app.buildgen.ru ведут на один IPv4; сайт и оба OAuth metadata endpoints доступны, защищённый MCP возвращает 401 без авторизации. Resource metadata: https://app.buildgen.ru/.well-known/oauth-protected-resource/api/mcp; issuer metadata: https://app.buildgen.ru/.well-known/oauth-authorization-server. Подтверждены S256, authorization_code, refresh_token и DCR. CIMD в текущей выдаче не объявлен. IP может меняться; правила firewall сверять с актуальными диапазонами провайдеров, не отключать TLS/RBAC ради совместимости. Реальные OAuth callback, refresh/revocation и установка во всех клиентах требуют отдельных тестов; CI проверяет пакет, а не аккаунты сторонних сервисов.

34 переносимых Agent Skills и индекс поставляются в полном ZIP. Подключение одного remote URL даёт серверные инструменты, но не загружает автоматически локальные инструкции. При отсутствии UI или Node использовать текстовые сценарии. Все записи — draft/review/apply/readback; не передавать сведения другому сервису без явного пользовательского запроса.

Кандидат 0.9.0: при наличии на сервере инструментов `list_agent_skills` и `get_agent_skill` MCP-only клиент может получать инструкции по запросу. До развёртывания backend это не гарантируется.
