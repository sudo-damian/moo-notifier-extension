# Moo Notifier

Local character position monitoring and Discord alerts for Moo Classic.

**Version: 0.11.1 - Closed Beta**

Independent community project, not an official Moo Classic product.

## Features

- Local character position monitoring.
- Lost Tower safe zone detection on the 1x world.
- Discord alerts when a character enters the configured safe zone.
- Personal Discord mentions.
- Independent monitoring in separate browser profiles.

## Installation - Chrome / Edge

1. Download the beta ZIP from GitHub Releases.
2. Extract the archive.
3. Open chrome://extensions or edge://extensions.
4. Enable Developer Mode.
5. Select Load unpacked.
6. Select the extracted moo-connector directory.
7. Pin Moo Notifier to your browser toolbar.

## Configuration

1. Open the designated private Discord alerts channel.
2. Run /connect.
3. Copy your private connection code.
4. Open Moo Notifier and expand Connection settings.
5. Paste the connection code and grant Discord access when requested.
6. Open https://mooclassic.com/account/ on your own account.
7. Start local monitoring.
8. Enable Discord alerts if they are disabled.

Keep your browser and account tab open.

For different accounts, use separate browser profiles.

## Privacy and security

- No Moo Classic passwords, cookies or login credentials are collected.
- Character monitoring takes place locally in your browser.
- The extension observes information already displayed by the account page.
- No additional game requests are initiated by the extension.
- Alerts are sent directly to Discord using your private connection.
- Your private connection code must not be shared.
- Members with access to the shared Discord channel can see alerts.
- Personal mentions target the configured Discord recipient during normal use.
- Discord notification delivery depends on your Discord settings.

To revoke your Discord connection, use /disconnect in Discord.

## Beta limitations

- Only Lost Tower on the 1x world is supported.
- Entering the safe zone indicates a suspected death, not confirmed death.
- Returning to town manually may also trigger an alert.
- Monitoring depends on fresh information from the account page.
- Other maps and features are not included in this beta.

## Source and verification

The extension source is available in the moo-connector directory.

SHA256SUMS.txt contains the checksum of the original beta ZIP.

SOURCE-SHA256SUMS.txt contains the checksums of the individual extension files.

On Windows, verify the downloaded ZIP using PowerShell:

    Get-FileHash .\Moo-Notifier-0.11.1-beta.zip -Algorithm SHA256

Compare the result with SHA256SUMS.txt.

Checksums verify file integrity, not the safety of the source code.

---

# Instrukcja po polsku

## Instalacja

1. Pobierz paczke ZIP z GitHub Releases.
2. Rozpakuj archiwum.
3. Otworz chrome://extensions lub edge://extensions.
4. Wlacz tryb dewelopera.
5. Wybierz Load unpacked / Zaladuj rozpakowane.
6. Wskaz rozpakowany katalog moo-connector.
7. Przypnij rozszerzenie do paska przegladarki.

## Konfiguracja

1. Na wyznaczonym kanale Discord wpisz /connect.
2. Skopiuj prywatny kod polaczenia.
3. Otworz rozszerzenie i Connection settings.
4. Wklej kod i zaakceptuj dostep do Discorda.
5. Otworz swoje konto na https://mooclassic.com/account/
6. Kliknij Start local monitoring.
7. Upewnij sie, ze alerty Discord sa wlaczone.

Przegladarka oraz zakladka konta musza pozostac otwarte.

Dla roznych kont uzywaj osobnych profili przegladarki.

## Prywatnosc

Rozszerzenie nie pobiera hasel, cookies ani danych logowania.
Monitorowanie odbywa sie lokalnie.

Nie udostepniaj prywatnego kodu polaczenia innym osobom.

Alerty sa widoczne dla uczestnikow kanalu Discord.
Oznaczenie dotyczy skonfigurowanego odbiorcy.

Polecenie /disconnect uniewaznia polaczenie.

## Ograniczenia wersji beta

Obslugiwany jest Lost Tower na swiecie 1x.
Wejscie do safe zone oznacza podejrzenie smierci postaci.
Reczny powrot do miasta rowniez moze wywolac alert.

Projekt niezalezny od administracji Moo Classic.
