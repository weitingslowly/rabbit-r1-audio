# Spotify Integration Setup

> **Disclaimer**: Spotify is a trademark of Spotify AB. This project is independent and not affiliated with or endorsed by Spotify.

`030 // A-01` integrates Spotify in two layers so playback works cleanly on the Rabbit R1 without leaving the monochrome player interface:
1. **Spotify Android App Remote SDK (`0.8.0`)** — drives playback control, home recommendations, and Liked Songs (`addToLibrary` / `removeFromLibrary`) through the official Spotify app running in the background.
2. **Spotify Web API (PKCE OAuth)** — powers **Search** (`WHEEL` / `KEYS` / `注音`), **Your Library** (Liked Songs, Followed Artists, Saved Albums, Playlists), and **Add to Playlist**. No client secret is required; refresh tokens stay in app-private Android `SharedPreferences`.

Per project design, Spotify is strictly **Wi-Fi streaming only** (no offline downloads).

---

## Important Spotify Developer Policy Notes (2026)

Under Spotify's Developer Mode rules (effective February 2026):
- Every user who builds this project **must register their own Spotify Developer App** — do not share Client IDs.
- The Developer Mode app owner must have an active **Spotify Premium** account.
- Each Developer Mode app can authorize up to **5 users**.
- Personal tier search returns up to **10 results per category** (`track`, `artist`, `album`, `playlist`).
- Official editorial playlists (`37i9…`) return `404` on Web API; the device bridge automatically falls back to App Remote to list their tracks.

---

## Step-by-Step Setup

### 1. Obtain Your Signing Keystore SHA-1 Fingerprint
Spotify App Remote verifies the Android package name (`com.r1.audio`) and the SHA-1 fingerprint of the keystore used by `device/build.sh`:

```bash
keytool -list -v -keystore tools/r1audio-debug.keystore -alias r1 -storepass android
```

Copy the `SHA1:` fingerprint from the output. *(If the keystore does not exist yet, run `./device/build.sh` once after creating `device/spotify.json`, or generate it first with `keytool`.)*

### 2. Create a Spotify Developer App
1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create a new app.
2. **Redirect URIs**: Add:
   ```text
   r1audio://callback
   ```
3. **Android packages**: Add package name `com.r1.audio` together with your keystore's **SHA-1** fingerprint from Step 1.
4. **APIs used**: Check both **Android** and **Web API**.
5. Save and copy your **Client ID**.

### 3. Configure Local `device/spotify.json`
`device/spotify.json` is listed in `.gitignore` and is never committed. Copy the public template and insert your own Client ID:

```bash
cp device/spotify.example.json device/spotify.json
```

Edit `device/spotify.json`:

```json
{
  "clientId": "YOUR_SPOTIFY_CLIENT_ID",
  "redirectUri": "r1audio://callback"
}
```

During `./device/build.sh`, this file is compiled into `device/out/gen/com/r1/audio/SpotifyConfig.java`. The build stops with an error if `device/spotify.json` is missing or still contains the placeholder value.

### 4. Authorize on the Rabbit R1
1. Sideload the official Spotify Android app on the R1 via `adb install` and sign in once.
2. Open **SPOTIFY** in `030 // A-01`:
   - First entry triggers **App Remote** authorization (Spotify opens briefly, then automatically returns to the player within ~1.5 s).
   - First use of **Search**, **Your Library**, or **Add to Playlist** opens an in-app full-screen WebView PKCE consent screen (with a top-right `✕ 取消` button). Requested scopes:
     - `user-read-private`
     - `user-library-read`
     - `playlist-read-private`
     - `playlist-read-collaborative`
     - `user-follow-read`
     - `playlist-modify-public`
     - `playlist-modify-private`
3. You can also control playback remotely from your phone via **Spotify Connect** while both devices share the same Wi-Fi network.
