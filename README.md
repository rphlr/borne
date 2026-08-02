# Borne

**Transfert de fichiers en qualité originale entre Samsung, Mac, iPhone et Windows — sans Internet, sans Bluetooth, sans routeur, sans AirDrop.**

Un ordinateur devient la « borne » : il sert une page web locale sur un réseau Wi-Fi direct (hotspot d'un téléphone ou point d'accès local). Les téléphones n'installent **rien** : appareil photo pour scanner le QR, navigateur pour envoyer/recevoir. Les fichiers passent **octet pour octet** (aucune recompression) et chaque transfert est **vérifié par SHA-256** des deux côtés.

## Architecture

```
borne/
├── crates/server/     Serveur Rust (axum) : page embarquée, download avec Range,
│                      upload par morceaux avec reprise (409 → offset), SHA-256, SSE
├── apps/web/          Page téléphone (React + Vite + Tailwind) servie par la borne :
│                      hash-wasm en streaming, wake lock, tutoriels iOS/Android
├── apps/desktop/      App desktop Tauri 2 (Mac + Windows) : QR de connexion,
│                      partage par glisser-déposer, réception en direct
└── android/           App compagnon « balise » : LocalOnlyHotspot sans SIM + QR Wi-Fi
```

## Les trois scénarios types

1. **Samsung → Mac** : le Samsung crée le réseau (hotspot, ou l'app compagnon Borne
   sans SIM), le Mac s'y connecte et lance Borne, le Samsung scanne le QR et envoie
   depuis Chrome.
2. **Mac → iPhone** : l'iPhone active son partage de connexion (SIM requise, aucune
   donnée consommée — ou le Samsung sert de balise), le Mac s'y connecte, l'iPhone
   scanne le QR de Borne et télécharge depuis Safari.
3. **iPhone → Windows** : le PC (ou un téléphone) héberge le réseau, l'iPhone rejoint,
   scanne le QR de Borne et téléverse depuis Safari.

## Contraintes vérifiées (imposées par les OS)

- **iPhone ne crée jamais le réseau** sans forfait cellulaire actif ; il est toujours client.
- **Photos iPhone** : le sélecteur « Photothèque » de Safari convertit les HEIC en JPEG
  (perte). Chemin garanti bit-perfect : Photos → Partager → *Enregistrer dans Fichiers*,
  puis choisir via l'app **Fichiers**. Les vidéos partent en original.
- **Écran allumé pendant un envoi** depuis un téléphone (iOS suspend le JavaScript au
  verrouillage) ; les téléchargements, eux, survivent au verrouillage.
- **Android** : choisir les fichiers depuis le stockage local, pas Google Drive/Photos cloud.
- **macOS ne sait plus créer de point d'accès fiable** : la borne Mac se connecte au
  réseau d'un téléphone.

## Développement

```bash
pnpm install
pnpm build:web                 # page téléphone (embarquée dans le binaire)
pnpm server -- --share x.mp4   # serveur headless : http://localhost:17777
pnpm dev:desktop               # app desktop (tauri dev)
pnpm build:desktop             # bundle .app / .exe

cd android && JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home \
  ./gradlew assembleDebug      # APK compagnon
```

⚠️ Le dépôt vit sur un volume exFAT : les artefacts de build sont redirigés sur le
disque interne (`~/.borne-build/`) et les fichiers AppleDouble `._*` doivent être
purgés s'ils cassent un build : `find . -name "._*" -delete`.

## Feuille de route

- Création automatique du point d'accès **Windows** (soft-AP Wi-Fi Direct legacy, approche Feem)
- Reprise d'un envoi après rechargement de la page (persistance des uploads `.part`)
- Code PIN de session pour verrouiller la borne dans les lieux publics
- mDNS (`borne.local`) en complément des QR
