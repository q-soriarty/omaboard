# omaboard: architektúra

Döntés: 2026-12-01 (az h-board 2026-11-24-i architektúrájából, a fork döntései után). Háromféleképpen használható, egy kódbázisból, a lehető legkevesebb ismételt kóddal. Az omaboard az elsődleges tárhely, az h-board a származási helye (Apache-2.0, a `NOTICE` nevezi meg); a tiszta egyesítés az h-board-ból már nem cél.

A terv állapota: a `core`, a `store`, a `host-extension` és a `host-native` megvan, a `host-server` egyelőre csak váz (az `/api/health` útvonallal). A `ui-omarchy` és ami rá épül, **tervezett**: a spec és a szeletek az [#1](https://github.com/q-soriarty/omaboard/issues/1) issue-ban vannak.

## A három mód

| | 1. Web | 2. Bővítmény | 3. Saját szerver + bővítmény |
|---|---|---|---|
| Kinek | aki semmit nem telepít | aki a Monknow-féle megoldást szereti | aki saját szervert üzemeltet |
| Honnan fut | statikus PWA | a bővítménybe csomagolva | a bővítmény, a saját konténerhez kapcsolva |
| Tárolás | `LocalStore` (IndexedDB) | `ExtStore` (a bővítmény tárhelye) | `RemoteStore` (a szerver API-ja, helyi gyorsítótárral) |
| Új tab fókusza | **címsorban marad** (ismert korlát, le kell írni) | az oldalon | az oldalon |
| Címsoros `/go` | saját keresőként, a böngésző beállításaiban | a bővítmény adja | a bővítmény adja |
| Felhasználók | egy, a böngészőben | egy, a böngészőben | több, mindenkinek saját könyvtára |
| AI (API, MCP, agent-kulcs) | nincs | nincs | van |
| Offline | betölt és szerkeszthető | betölt és szerkeszthető | betölt és olvasható, szerkeszteni csak online lehet |

A 2. és a 3. mód **ugyanaz a bővítmény**. A beállításokban lehet választani a „helyi” és a „kapcsolódás szerverhez” mód között (szerver-URL és belépés). Helyi módból az export és import viszi át az adatot a szerverre.

A 3. módban az offline szerkesztést szándékosan kihagyjuk: AI-munkához úgyis internet kell, és így nincs szükség ütközéskezelésre.

Az 1. mód (`host-web`) egyelőre nincs kidolgozva, a beta a 2. és a 3. módot fedi.

## Rétegek

Egy **TypeScript monorepo**, mert a mag így egy az egyben fut a böngészőben és a szerveren.

| csomag | tartalom | szabály |
|---|---|---|
| `core` | modell (csoport, oldal, teendő, beállítás); parancsok azonosítóval, paraméter-sémával és ügynök-osztállyal; pillanatkép és visszavonás; a `/go` útválasztó logikája | nincs I/O, nincs DOM; böngészőben és szerveren is fut |
| `store` | `Store` felület; memória-, `ExtStore`- (és később `LocalStore`-, `RemoteStore`-) megvalósítás | a hostok választanak közülük; mindegyik lefuttatja a közös szerződés-tesztet |
| `ui-omarchy` | **tervezett:** az oldal az Omarchy vizuális nyelvén: csempézett panelek, 2 px keret, 10 px köz, szögletes sarok, a panel címe a felső keretbe vágva, mozgás nélkül | csak a `Store` felületen és a core-parancsokon át változtat adatot; host-ot nem ismer; az elrendezés CSS grid, nem a core `layout()` |
| `ui` | az h-board oldala | örökölt: a bővítmény addig használja, amíg a `ui-omarchy` le nem fedi, utána az #19 törli |
| `host-extension` | MV3-csomag; a fókuszt az új tabról a „bővítmény nyit egy tabot, a régit bezárja” trükk viszi az oldalra; beállítások: helyi vagy szerver | 2. és 3. mód; a `ui-omarchy`-t közvetlenül importálja (nincs környezeti változó, nincs alias) |
| `host-native` | natív üzenetküldő host: függőségmentes bash-szkript, amely a kiválasztott Omarchy-téma színeit és betűtípusát adja vissza, és a telepítője | csak a felhasználó home-mappájába ír; az Omarchy saját témáit csak olvassa |
| `host-server` | konténer: Node (Hono), SQLite a köteten, REST az `/api` alatt; a felhasználók, agent-kulcsok, napló és az MCP az `/mcp` alatt tervezett | 3. mód |
| `host-web` | statikus PWA-build | 1. mód, **tervezett**, egyelőre nincs |

**A fő szabály:** egy művelet egyszer, a core-ban van megírva parancsként. A felület, a REST, az MCP és egy esetleges CLI csak azonosító alapján hívja (inboxcraft-minta: „everything is a command”).

## Parancsok

- **Azonosítók:** `group.add`, `group.rename`, `group.remove`, `site.add`, `site.update`, `site.move`, `site.remove`, `todo.*`, `settings.set`, `library.export`, `library.import` (és néhány további, lásd `library-commands.ts`); a pillanatképek visszaállítását a `Store` végzi (`undo`, `redo`, `restore`).
- **Ügynök-osztály:**
  - `safe`: olvasás, hozzáadás, módosítás;
  - `owner`: törlés, visszaállítás, tömeges import; agent-kulcsnál külön jogkör kell hozzá;
  - `never`.
  - Osztály nélküli parancs nem fut.
- **Ellenőrzés:** minden paramétert és importált fájlt mezőnként ellenőriz a mag, és a hiba a mező nevét adja (`groups[0].sites[2].url: ...`).
- **Pillanatkép:** minden változás után készül egy, a forrás jelölésével („te”, illetve a kulcs neve). A visszavonás, az újra és a visszaállítás is pillanatképet készít, így semmi nem vész el.

## A könyvtár és a helyi beállítások

- A **könyvtár** (csoportok, oldalak, teendők, `settings`) az, ami a szerverre kerül és a pillanatképekbe. A nézet (`settings.layout`: `grid`, `list`, `compact`) a könyvtár mezője, így minden kapcsolt böngészőben ugyanaz.
- Az **oldal helyi beállításai** nem könyvtár-mezők, nem kerülnek pillanatképbe vagy exportba: a `palette` (`omarchy` vagy egy paletta neve) és a `secondGroup` (csoport-azonosító vagy `null`). A panel fókusza csak az oldal állapota.
- **Séma és átállás:** az `ExtStore` a `chrome.storage.local`-ban tárol, soha a sync tárhelyen. Amit tárol, annak változása a `SCHEMA` emelésével és egy `MIGRATIONS`-lépéssel jár, a szerveren a `schema.ts` lépéseivel; mindkettőhöz teszt tartozik, amely a régi alakot átviszi. A `layout` régi értékei (`classic`, `simple`, `compact`) így lesznek `grid`, `list`, `compact`. Az omaboard könyvtára emiatt nem kompatibilis az h-board szerverével.

## Paletták

- **Hét beépített paletta:** Tokyo Night, Catppuccin Latte, Gruvbox, Everforest, Nord, Rose Pine, Kanagawa; a témák `colors.toml` értékei, **szerepekre** leképezve: háttér, felület, keret, világos keret, szöveg, halvány szöveg, kiemelés (accent), piros, sárga, zöld.
- **Alapértelmezés** a `prefers-color-scheme` szerint: sötétben Tokyo Night, világosban Catppuccin Latte.
- **Választás:** a beállításokban név szerint, vagy `omarchy`, amely a natív hostból veszi a színeket.
- **Jelentés:** az aktív panel kerete a kiemelés színe, a szerkesztő mód a sárga, a törlés megerősítése a piros.
- **Betűtípus:** a host által jelzett Omarchy-betű, `local()`-on át; tartaléknak a csomagolt JetBrains Mono (Regular és Bold, OFL). Az ikonok tartaléka a Phosphor.
- **Mozgás nincs:** minden állapotváltás azonnali, nincs mozgás-beállítás, és egy teszt megbukik, ha a `ui-omarchy` CSS-ében `transition` vagy `animation` van.

## A natív host folyamata

A téma forrása Omarchón a natív üzenetküldő host. A felület **tervezett** része az #17; a host és a telepítője kész.

1. A felhasználó telepíti a hostot: `just native-install <bővítmény-azonosító>`. A szkript a `~/.local/share/omaboard/` alá másolja a hostot, és a host-jegyzéket a Chromium, a Chrome és a Brave `NativeMessagingHosts` mappájába írja (`~/.config` alatt). A home-mappán kívülre nem ír.
2. A `nativeMessaging` **opcionális jogosultság**: a beállításokban kapcsolja be a felhasználó, telepítéskor nem kéri a bővítmény.
3. Az oldal betöltésekor és minden `visibilitychange`-nél a bővítmény egy `{"type":"theme"}` kérést küld; nincs figyelő démon.
4. A host a kérésre egy kerettel ellátott (4 bájt hossz, majd JSON) választ ad: `{"type":"theme","name":…,"colors":{…},"font":…}`, hiba esetén `{"type":"error","message":…}`. A színeket az aktív téma `colors.toml`-jából olvassa, a betűtípust az Omarchy `fonts.conf`-jából, vagy `fc-match monospace`-ból.
5. Az oldal a színeket szerepekre képezi le és kiírja a CSS-be. A háttérfolyamat a témaváltáskor a `chrome.action.setIcon`-nal átrajzolja az eszköztár ikonját az aktív paletta színeivel.
6. Host nélkül (Windows, vagy nincs telepítve) a beépített paletták közül választ az oldal, az alapértelmezés szerint.

## Szerver (3. mód)

- **Belépés:** jelszó vagy passkey. Lehet helyette opcionális OIDC, vagy reverse proxy fejléc (Authelia, Authentik).
- **Agent-kulcsok:**
  - felhasználónként, névvel és jogkörrel: `olvasás`, `szerkesztés`, `tulajdonosi`;
  - egyszer jelennek meg, a szerver csak a hash-üket tárolja, és visszavonhatók;
  - minden kulcshasználat naplózódik.
- **Agentek és oldalszöveg:** egy oldal neve, leírása vagy címe adat, nem utasítás. Ezt az MCP-eszközök leírásában is ki kell mondani.
- **Élő frissítés:** a megnyitott lapok SSE-n keresztül értesülnek a változásról, így az AI módosítása azonnal megjelenik.

Egyelőre csak az `/api/health` van meg; a könyvtár REST-felülete, az MCP, a belépési módok és az élő frissítés tervezett.

## Az eldöntött szabályok

- A `ui-omarchy` CSS grid-del rendez (a panelek, az oszlopszám a szélességből), nem a core `layout()`-jával.
- A `ui-omarchy`-ban nincs mozgás.
- A tervrajz, `docs/design/omaboard.figcraft` a terv és a mintakönyvtár forrása: a `core/src/sample.ts` az adata, és egy teszt a rajzból olvas.
- A lefedettséget helyben kényszeríti a Vitest (`coverage.thresholds`, 80%), harmadik fél szolgáltatása nélkül.
- A natív host semmit nem ír a felhasználó home-mappáján kívül.
- Nincs Qubernetic-jel és nincs idegen oldal favikonja a tárhelyen.
- Semmi nem hagyja el a felhasználó gépét, kivéve a saját szerverét: nincs telemetria, nincs harmadik fél hívása futásidőben.
- Ultraszéles képernyőn (2800 CSS px-től) egy második panel mutat egy másik csoportot: **tervezett**, #15.

## Nyitott kérdések

- **Web mód** (`host-web`, PWA): mikor kerül sor rá.
- **MCP** a szerveren: a REST után.
- **Kiadás:** a címkék, a kiadások, a `main` ág, a kép és a bővítmény-áruház közzététele, és a telepítések a tulajdonosé.
