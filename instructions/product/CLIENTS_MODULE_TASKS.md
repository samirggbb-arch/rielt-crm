# Clients Module Tasks

Рабочий backlog по разделу `Clients`.

Связанные файлы:

- [CONTENT.md](./CONTENT.md)
- [INTERACTIONS_SPEC.md](./frontend/src/features/dashboard/INTERACTIONS_SPEC.md)
- [ClientsListPage.tsx](./frontend/src/features/clients/pages/ClientsListPage.tsx)
- [ClientNewPage.tsx](./frontend/src/features/clients/pages/ClientNewPage.tsx)
- [ClientEditPage.tsx](./frontend/src/features/clients/pages/ClientEditPage.tsx)
- [ClientForm.tsx](./frontend/src/features/clients/components/ClientForm.tsx)

## Цель модуля

Довести `Clients` до рабочего production-like CRUD на Supabase:

- список клиентов;
- поиск;
- фильтрация по статусу;
- создание;
- редактирование;
- удаление;
- корректные ошибки и валидация;
- связь с авторизованным пользователем.

## Статус

### Уже есть

- route на список / создание / редактирование;
- API-клиент для `clients`;
- backend route layer;
- Supabase-backed service layer для `clients`;
- базовая frontend форма.

### Еще не доведено

- browser-проверка create/edit/delete на реальном Supabase;
- проверка пагинации и debounce/поиска на реальных данных Supabase;
- финальное согласование UI с `CONTENT.md`.

## Очередь задач

### 1. Foundation hardening

- [x] Убрать `ts-ignore` и `any` из `ClientForm`
- [x] Нормализовать `budget`, чтобы пустое поле не превращалось в случайное число
- [x] Добавить backend-валидацию `create/update/list`
- [x] Возвращать `400` для invalid payload, а не только `500`
- [x] Нормализовать server errors на frontend

### 2. List page

- [ ] Проверить пагинацию на реальных данных Supabase
- [x] Добавить явный `error state`
- [x] Добавить `empty state`
- [ ] Проверить debounce/поиск
- [ ] Привести таблицу ближе к `CONTENT.md` по колонкам и поведению

### 3. Create flow

- [x] Проверить успешное создание клиента в `public.clients`
- [x] Показать server error под формой
- [x] Добавить `Cancel`
- [x] После `create` возвращать пользователя в список с понятным состоянием

### 4. Edit flow

- [x] Загрузка клиента по `id`
- [x] `404` state если клиента нет
- [x] Ошибка сохранения
- [x] Confirm для delete
- [x] После delete возвращать в список

### 5. Product completion

- [x] Добавить бюджет в список, если нужен по `CONTENT.md`
- [x] Добавить сортировку
- [x] Подготовить клиентский dropdown для будущего `Deals`
- [x] Подготовить reusable query helpers для других модулей

## Порядок выполнения

1. Foundation hardening
2. Create / Edit
3. List page
4. Product completion

## Текущий спринт

### In progress

- [x] Backend validation + frontend error handling

### Next

- [x] Type-safe `ClientForm`
- [x] `404 / empty / error` states
- [ ] Проверка create/edit/delete на реальном Supabase
- [ ] Проверка пагинации на 20+ клиентах
