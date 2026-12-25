# Lakiery 💅

Aplikacja PWA do katalogowania kolekcji lakierów do paznokci, skanowania kodów kreskowych i planowania układu w 4-warstwowym organizerze.

## Funkcje

- Katalog lakierów ze zdjęciami, kodami kolorów (`#rrggbb`), filtrami (typ, rodzina koloru, temperatura, wykończenie, ulubione) i wyszukiwaniem podobnych odcieni.
- Skaner kodów kreskowych (EAN/UPC) z aparatu telefonu.
- Organizer (domyślnie 4 warstwy × 6×7):
  - warstwa 1: **Topy**,
  - warstwa 2: **Bazy**,
  - warstwy 3 i 4: **jedna wspólna paleta kolorów** ułożona ciągłym gradientem tęczowym (czerwienie → pomarańcze → żółcie → zielenie → błękity → fiolety → róże, na końcu neutralne: biel → szarości → czerń).
- Praca offline-first (IndexedDB w przeglądarce) oraz kopia zapasowa do pliku JSON.
- Automatyczna synchronizacja z serwerem (lokalny folder `data/` albo baza **Neon Postgres** w chmurze).

## Uruchomienie lokalne

```bash
npm install
npm run dev
```

Bez ustawionej zmiennej `DATABASE_URL` dane i zdjęcia zapisują się lokalnie w folderze `data/` (`data/db.json` i `data/photos/*.jpg`).

## Automatyczna synchronizacja

Synchronizacja uruchamia się automatycznie:
- przy każdym otwarciu aplikacji,
- po odzyskaniu połączenia z internetem (`online`),
- po powrocie do karty (jeśli od ostatniej próby minęło > 30 s),
- około 3 sekundy po każdej lokalnej zmianie (np. dodanie, edycja, usunięcie lakieru, zmiana ustawień lub układu),
- co 5 minut, gdy karta jest widoczna.

Na pasku nawigacji (desktop) i w prawym górnym rogu (telefon, tylko w ważnych stanach) wyświetlany jest aktualny status synchronizacji. W zakładce **Ustawienia** możesz ją także uruchomić ręcznie.

## Wdrożenie w chmurze (Vercel + Neon Postgres)

Zalecany hosting to **Vercel** (plan Hobby, darmowy, zawsze dostępny, bez usypiania) + **Neon Postgres** (darmowy plan 0,5 GB, trwała baza danych).

1. **Wypchnij zmiany na GitHub** (repozytorium `Matik541/nail-colection`).
2. Wejdź na [vercel.com](https://vercel.com) → **Add New → Project** i zaimportuj repozytorium z GitHuba.
3. W projekcie na Vercelu przejdź do **Storage → Create Database → Neon (Free)** i kliknij **Connect** — Vercel automatycznie ustawi zmienną `DATABASE_URL`.
4. W **Settings → Environment Variables** dodaj zmienną `SYNC_TOKEN` (długie, losowe hasło chroniące endpointy `/api/sync`).
5. Zrób **Redeploy** projektu.
6. **Przenieś istniejące dane z komputera do bazy Neon:**
   - Najpierw zsynchronizuj wszystkie lokalne urządzenia ze swoim dotychczasowym serwerem (tak, aby najnowsze dane i zdjęcia znalazły się w lokalnym folderze `data/`).
   - Pobierz zmienne środowiskowe:
     ```bash
     npx vercel env pull .env.local
     ```
     (lub ręcznie utwórz `.env.local` i wklej do niego `DATABASE_URL=...`).
   - Uruchom migrację:
     ```bash
     npm run migrate:data
     ```
7. Otwórz adres `https://<twoj-projekt>.vercel.app` na telefonie i komputerze → wejdź w **Ustawienia** → wpisz hasło synchronizacji (`SYNC_TOKEN`) i kliknij **Zapisz hasło**. Auto-sync pobierze całą kolekcję ze zdjęciami.
8. Na telefonie wybierz **„Dodaj do ekranu głównego”**, aby zainstalować aplikację jak zwykłą apkę.

> **Ważne:** Dane w przeglądarce (IndexedDB) są przypisane do domeny. Dane zapisane pod starym adresem lokalnym (np. `http://192.168.x.x:3000`) nie przeniosą się automatycznie pod nowy adres `vercel.app` — dlatego przed zmianą wykonaj synchronizację i krok migracji `npm run migrate:data`.

## Zmienne środowiskowe

Szablon znajduje się w [`.env.example`](.env.example):

- `DATABASE_URL` – connection string do Neon Postgres (na Vercelu ustawiany automatycznie).
- `SYNC_TOKEN` – hasło wymagane do korzystania z API `/api/sync` (opcjonalne w lokalnym devie).
