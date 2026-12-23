import Phaser from "phaser";
import { account } from "./account";
import { onBack } from "./back";
import { lang, t, tMsg } from "./i18n";
import { PAL } from "./palette";
import { saveSettings, settings } from "./settings";
import { board, bottomY, grow, toast, topBar } from "./shelf";
import { GAME_W, tableKey } from "./textures";
import { centerOnTallScreens, fitCamera, makeButton, makeLabel, topY } from "./ui";

/** Sound, looks, language, and keeping progress with a Google Play Games account. */
export class SettingsScene extends Phaser.Scene {
  private saving: { destroy(): void }[] = [];
  /** Top of the board about keeping progress. */
  private saveY = 0;

  constructor() {
    super("settings");
  }

  create() {
    fitCamera(this);
    account.connect();
    this.saving = [];
    this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);
    const back = () => this.scene.start("menu");
    topBar(this, t("Settings"), t("Back"), back);
    onBack(this, back);

    // Each setting stands on its own shelf: its name on the left, a tile to change it on the right.
    const rowH = 50 + grow(0.1, 12);
    const top = topY(48);
    const options: [string, string, boolean, () => void][] = [
      [t("Sound"), settings.sound ? t("On") : t("Off"), settings.sound, () => saveSettings({ sound: !settings.sound })],
      [t("Retro screen"), settings.crt ? t("On") : t("Off"), settings.crt, () => saveSettings({ crt: !settings.crt })],
      // Shown in both languages, so it can be found from either.
      [lang() === "tr" ? "Dil / Language" : "Language / Dil", lang() === "tr" ? "Türkçe" : "English", true, () => {
        saveSettings({ lang: lang() === "tr" ? "en" : "tr" });
        document.documentElement.lang = lang();
      }],
    ];
    board(this, top, rowH * options.length + 10, options.map((_, i) => rowH * (i + 1) - 6));
    options.forEach(([name, value, on, change], i) => {
      const y = top + rowH * (i + 1) - 6 - 16;
      makeLabel(this, 16, y, name).setOrigin(0, 0.5);
      makeButton(this, GAME_W - 60, y, 92, value, () => {
        change();
        this.scene.restart();
      }, true, 2, on ? "blue" : "black");
    });

    this.saveY = top + rowH * options.length + 10 + 14 + grow(0.1, 12);
    board(this, this.saveY, 122);
    makeLabel(this, GAME_W / 2, this.saveY + 20, t("Keep your coins and items"), PAL.gold);
    this.showSaving();

    makeLabel(this, GAME_W / 2, bottomY() - 6, `v${__APP_VERSION__}`, PAL.hint, 1);
    const off = [
      account.onChange(() => this.showSaving()),
      account.onNotice((m) => toast(this, m, PAL.gold)),
      account.onError((m) => toast(this, tMsg(m), PAL.danger)),
    ];
    this.events.once("shutdown", () => off.forEach((fn) => fn()));
  }

  /** Whether progress is safe with Google, and what the player can do about it. */
  private showSaving() {
    for (const o of this.saving) o.destroy();
    const x = GAME_W / 2;
    const y = this.saveY;
    const lines = (a: string, b: string) => [makeLabel(this, x, y + 42, a, PAL.hint, 1), makeLabel(this, x, y + 56, b, PAL.hint, 1)];
    const { google, saved } = account;
    if (google === "linked") this.saving = lines(t("Saved to your Google Play Games account."), t("They come back by themselves after a reinstall."));
    else if (google === "taken") this.saving = lines(t("This progress is already kept with"), t("another Google Play Games account."));
    else if (google === "none") this.saving = lines(t("Google Play Games keeps them safe"), t("in the Android app from Google Play."));
    else if (google === "saved" && saved) {
      let sure = false;
      const use = makeButton(this, x, y + 88, 220, t("Use saved progress"), () => {
        if (sure) return account.useSaved();
        // It throws away this phone's own progress, so ask once more.
        sure = true;
        use.setLabel(t("Tap again to replace"));
        toast(this, t("This replaces the progress on this phone"), PAL.gold);
      }, true, 2, "blue");
      this.saving = [...lines(t("Your Google account has saved progress:"), t("level {0}, {1} coins", saved.level, saved.coins)), use];
    } else
      this.saving = [
        ...lines(t("Sign in once and they come back"), t("by themselves after a reinstall.")),
        makeButton(this, x, y + 88, 220, t("Sign in with Play Games"), () => void account.signIn(true), true, 2, "blue"),
      ];
  }
}
