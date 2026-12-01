# omaboard: architektúra

Döntés: 2026-12-01 (az h-board 2026-11-24-i architektúrájából, a fork döntései után); ugyanaznap módosítva: a saját szerver és a web mód elesett ([#27](https://github.com/q-soriarty/omaboard/issues/27)), egy mód maradt. Az omaboard az elsődleges tárhely, az h-board a származási helye (Apache-2.0, a `NOTICE` nevezi meg); a tiszta egyesítés az h-board-ból már nem cél.

A terv állapota: a `core`, a `store`, a `host-extension` és a `host-native` megvan, a szerver elesett. A `ui-omarchy` és ami rá épül, **tervezett**: a spec és a szeletek az [#1](https://github.com/q-soriarty/omaboard/issues/1) issue-ban vannak.

## Az egy mód

Az omaboard **egy helyi Chromium-bővítmény**, amely az új tabot veszi át. Nincs szerver, nincs fiók, nincs felhasználókezelés, nincs web mód, nincs konténer.

| | |
|---|---|
| Honnan fut | a bővítménybe csomagolva (MV3), Chrome, Brave, Edge, Helium |
| Tárolás | `ExtStore`: a böngészőprofil `chrome.storage.local` tárhelye |
| Új tab fókusza | az oldalon (a bővítmény nyit egy tabot, a régit bezárja) |
| Címsoros `/go` | a bővítmény adja |
| Felhasználók | egy, a böngészőprofil |
| Gépek között | export és import (a beállításokban): egy JSON-fájl viszi a teljes könyvtárat |
| AI | **tervezett:** helyi MCP-híd, lásd lent; nincs megvalósítva |
| Offline | betölt és szerkeszthető, mert minden helyi |

Az adat nem hagyja el a gépet. Nincs szinkron: ha két gépen is kell ugyanaz a könyvtár, az export és az import viszi át.

## Rétegek

Egy **TypeScript monorepo**: a tiszta, I/O nélküli mag egyszerűen tesztelhető, és a felület meg a tervezett MCP-híd ugyanazt használja.

| csomag | tartalom | szabály |
|---|---|---|
| `core` | modell (csoport, oldal, teendő, beállítás); parancsok azonosítóval, paraméter-sémával és ügynök-osztállyal; pillanatkép és visszavonás; a `/go` útválasztó logikája | nincs I/O, nincs DOM, nincs függőség; böngészőben fut |
| `store` | `Store` felület; memória- és `ExtStore`-megvalósítás | a hostok választanak közülük; mindegyik lefuttatja a közös szerződés-tesztet |
| `ui-omarchy` | **tervezett:** az oldal az Omarchy vizuális nyelvén: csempézett panelek, 2 px keret, 10 px köz, szögletes sarok, a panel címe a felső keretbe vágva, mozgás nélkül | csak a `Store` felületen és a core-parancsokon át változtat adatot; host-ot nem ismer; az elrendezés CSS grid, nem a core `layout()` |
| `ui` | az h-board oldala | örökölt: a bővítmény addig használja, amíg a `ui-omarchy` le nem fedi, utána az #19 törli |
| `host-extension` | MV3-csomag; a fókuszt az új tabról a „bővítmény nyit egy tabot, a régit bezárja” trükk viszi az oldalra; beállítások | a `ui-omarchy`-t közvetlenül importálja (nincs környezeti változó, nincs alias) |
| `host-native` | natív üzenetküldő host: függőségmentes bash-szkript, amely a kiválasztott Omarchy-téma színeit és betűtípusát adja vissza, és a telepítője | csak a felhasználó home-mappájába ír; az Omarchy saját témáit csak olvassa |

**A fő szabály:** egy művelet egyszer, a core-ban van megírva parancsként. A felület és a tervezett helyi MCP-híd (#29) csak azonosító alapján hívja (inboxcraft-minta: „everything is a command”).

## Parancsok

- **Azonosítók:** `group.add`, `group.rename`, `group.remove`, `site.add`, `site.update`, `site.move`, `site.remove`, `todo.*`, `settings.set`, `library.export`, `library.import` (és néhány további, lásd `library-commands.ts`); a pillanatképek visszaállítását a `Store` végzi (`undo`, `redo`, `restore`).
- **Ügynök-osztály:**
  - `safe`: olvasás, hozzáadás, módosítás;
  - `owner`: törlés, visszaállítás, tömeges import; az ügynöknek külön jogkör (owner scope) kell hozzá;
  - `never`.
  - Osztály nélküli parancs nem fut.
- **Ellenőrzés:** minden paramétert és importált fájlt mezőnként ellenőriz a mag, és a hiba a mező nevét adja (`groups[0].sites[2].url: ...`).
- **Pillanatkép:** minden változás után készül egy, a forrás jelölésével („te”, illetve az ügynök neve). A visszavonás, az újra és a visszaállítás is pillanatképet készít, így semmi nem vész el.

## A könyvtár és a helyi beállítások

- A **könyvtár** (csoportok, oldalak, teendők, `settings`) az, ami a pillanatképekbe és az exportba kerül. A nézet (`settings.layout`: `grid`, `list`, `compact`) a könyvtár mezője, így az exporttal együtt utazik egy másik gépre.
- Az **oldal helyi beállításai** nem könyvtár-mezők, nem kerülnek pillanatképbe vagy exportba: a `palette` (`omarchy` vagy egy paletta neve) és a `secondGroup` (csoport-azonosító vagy `null`). A panel fókusza csak az oldal állapota.
- **Séma és átállás:** az `ExtStore` a `chrome.storage.local`-ban tárol, soha a sync tárhelyen. Amit tárol, annak változása a `SCHEMA` emelésével és egy `MIGRATIONS`-lépéssel jár. Minden lépéshez teszt tartozik, amely a régi alakot átviszi. A `layout` régi értékei (`classic`, `simple`, `compact`) így lesznek `grid`, `list`, `compact`. Az omaboard könyvtára emiatt nem kompatibilis az h-board exportjával.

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

## Helyi MCP-híd (tervezett, #29)

Nincs megvalósítva. A cél: a felhasználó a saját gépén futó AI-jával (MCP-kliens) kezelhesse a könyvtárát, szerver és fiók nélkül. A megvalósítás részletei az [#29](https://github.com/q-soriarty/omaboard/issues/29) issue-ban dőlnek el; ide csak az kerül, ami már most kötelező:

- **Parancsok:** a híd a core parancsait hívja azonosító alapján, más úton nem változtat adatot. Ezért marad meg minden parancs ügynök-osztálya (`safe`, `owner`, `never`), és osztály nélküli parancs nem fut.
- **Pillanatkép:** minden ügynöki módosítás pillanatképet készít a forrás jelölésével, így egy `z` vagy a visszaállítás panel visszahozza.
- **Agentek és oldalszöveg:** egy oldal neve, leírása vagy címe adat, nem utasítás. Ezt az MCP-eszközök leírásában is ki kell mondani.
- **Adat:** a könyvtár a böngészőprofilban marad; a híd nem hoz létre második tárolót.

## Az eldöntött szabályok

- A `ui-omarchy` CSS grid-del rendez (a panelek, az oszlopszám a szélességből), nem a core `layout()`-jával.
- A `ui-omarchy`-ban nincs mozgás.
- A tervrajz, `docs/design/omaboard.figcraft` a terv és a mintakönyvtár forrása: a `core/src/sample.ts` az adata, és egy teszt a rajzból olvas.
- A lefedettséget helyben kényszeríti a Vitest (`coverage.thresholds`, 80%), harmadik fél szolgáltatása nélkül.
- A natív host semmit nem ír a felhasználó home-mappáján kívül.
- Nincs Qubernetic-jel és nincs idegen oldal favikonja a tárhelyen.
- Semmi nem hagyja el a felhasználó gépét: nincs telemetria, nincs harmadik fél hívása futásidőben.
- Ultraszéles képernyőn (2800 CSS px-től) egy második panel mutat egy másik csoportot: **tervezett**, #15.

## Nyitott kérdések

- **Helyi MCP-híd:** a megvalósítás és a kapcsolat módja ([#29](https://github.com/q-soriarty/omaboard/issues/29)).
- **Kiadás:** a címkék, a kiadások, a `main` ág, a bővítmény-áruház közzététele, és a telepítések a tulajdonosé.
