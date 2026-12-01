# Подключение к AI-экосистемам

REMCOD использует один удалённый MCP endpoint: https://app.buildgen.ru/api/mcp. Клиентские манифесты и навыки — адаптеры поставки; сервер и права определяют действительные возможности. Все подключения должны использовать OAuth и собственный контекст пользователя/организации. Не копировать токены в исходники и не обходить отказ сервера.

## ChatGPT и Codex

ChatGPT: добавьте custom MCP server в Plugins, укажите endpoint, OAuth, завершите подключение и проверьте доступные инструменты. ZIP с навыками и аккаунтное подключение MCP — разные сценарии. Для Codex используйте marketplace и поставляемый .codex-plugin/plugin.json, либо встроенную настройку remote MCP. Проверяйте фактическую поддержку регистрации клиента в установленной версии. Официальная документация: https://developers.openai.com/plugins/build/auth и https://developers.openai.com/plugins/deploy/connect-chatgpt.

## Claude Code

Используйте marketplace с .claude-plugin/marketplace.json, либо remote HTTP MCP через встроенную конфигурацию клиента. Авторизуйте сервер штатным способом. Документация: https://code.claude.com/docs/en/mcp.

## DeepSeek Harness

Нативный адаптер @deepseek-ai/dsh-mcp-client использует Streamable HTTP. Для OAuth предпочтителен штатный MCP manager с Authorization и WebServer, credentials provider и отдельной авторизацией. Пример структуры статической конфигурации для окружения с этими службами:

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

Выполните явную авторизацию в manager; одна статическая запись не запускает OAuth. Не добавляйте Authorization header при oauth. Проверяйте фактическую конфигурацию установленной версии Harness. Ссылки: https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/mcp/mcp-client/README.md и https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/mcp.md.

## Cursor, VS Code, другие MCP hosts

Используйте встроенный remote Streamable HTTP MCP с OAuth, если клиент его поддерживает. Загружайте переносимые SKILL.md только при поддержке Agent Skills. Не рассчитывайте на запуск Node.js или графические MCP Apps во всех клиентах: текстовая схема работы доступна в навыках. Если клиент не поддерживает необходимый OAuth, не заменять его общим ключом или небезопасным прокси.

## Матрица проверки

Локальная сборка проверяет portable/Codex/Claude manifests, маршрутизацию навыков, сценарные тесты и ZIP. Ручная проверка DeepSeek Harness и других клиентов с реальным OAuth не заявляется. Для каждого клиента перед объявлением полной совместимости пройти: подключение и авторизация, discovery, чтение проекта, пагинация, отказ доступа к другой организации, подготовка/подтверждение черновика, неопределённый результат записи без повторного apply, ошибки OAuth и отзыв доступа. Мутации только на тестовом проекте.

MCP 2026-07-28 развивает протокол без сессий, CIMD вместо DCR и согласование расширений. Совместимость с предыдущими клиентами сохранять на сервере; не подменять серверное согласование протокола версией клиентского пакета. См. https://blog.modelcontextprotocol.io/posts/2026-07-28/.

## Форматы ответов (0.7.1)

Локальные обработчики каталогов и выполнения используют общий декодер объектных ответов MCP. Он принимает raw JSON, structuredContent, одиночный JSON text block и JSON-RPC result. Не заменяет проверку бизнес-схемы и OAuth. Ошибка на любом уровне, обрезка или невалидный structuredContent запрещают подтверждать результат; fallback к тексту при ошибке запрещён. Сквозную совместимость каждого клиента проверять отдельно.
