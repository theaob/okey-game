import Phaser from "phaser";
import { account } from "./account";
import { onBack } from "./back";
import { type HtmlText, htmlButton, htmlText } from "./html";
import { lang, t, tMsg } from "./i18n";
import { PAL } from "./palette";
import { saveSettings, settings } from "./settings";
import { GAME_W, tableKey } from "./textures";
import { centerOnTallScreens, fitCamera, topY } from "./ui";

/** Sound, looks, language, and keeping progress with a Google Play Games account. */
export class SettingsScene extends Phaser.Scene {
  private msg!: HtmlText;
  private saving: { destroy(): void }[] = [];

  constructor() {
    super("settings");
  }

  create() {
    fitCamera(this);
    account.connect();
    this.saving = [];
    const x = GAME_W / 2;
    this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);
    const back = () => this.scene.start("menu");
    htmlButton(this, 32, topY(18), 58, t("Back"), back);
    onBack(this, back);
    htmlText(this, x, 60, t("Settings"), { size: 24, color: PAL.gold, weight: 900 });

    this.option(104, settings.sound ? t("Sound: on") : t("Sound: off"), () => saveSettings({ sound: !settings.sound }));
    this.option(142, settings.crt ? t("Retro screen: on") : t("Retro screen: off"), () => saveSettings({ crt: !settings.crt }));
    // Shown in both languages, so it can be found from either.
    this.option(180, lang() === "tr" ? "Dil / Language: Türkçe" : "Language / Dil: English", () => {
      saveSettings({ lang: lang() === "tr" ? "en" : "tr" });
      document.documentElement.lang = lang();
    });

    htmlText(this, x, 224, t("Keep your coins and items"), { size: 13, color: PAL.gold });
    this.showSaving();

    this.msg = htmlText(this, x, 340, "", { size: 10 });
    const off = [
      account.onChange(() => this.showSaving()),
      account.onNotice((m) => this.say(m, PAL.gold)),
      account.onError((m) => this.say(tMsg(m), PAL.danger)),
    ];
    this.events.once("shutdown", () => off.forEach((fn) => fn()));
  }

  /** Whether progress is safe with Google, and what the player can do about it. */
  private showSaving() {
    for (const o of this.saving) o.destroy();
    const x = GAME_W / 2;
    const lines = (a: string, b: string) => [htmlText(this, x, 244, a, { size: 10, color: PAL.hint }), htmlText(this, x, 257, b, { size: 10, color: PAL.hint })];
    const { google, saved } = account;
    if (google === "linked") this.saving = lines(t("Saved to your Google Play Games account."), t("They come back by themselves after a reinstall."));
    else if (google === "taken") this.saving = lines(t("This progress is already kept with"), t("another Google Play Games account."));
    else if (google === "none") this.saving = lines(t("Google Play Games keeps them safe"), t("in the Android app from Google Play."));
    else if (google === "saved" && saved) {
      let sure = false;
      const use = htmlButton(this, x, 296, 220, t("Use saved progress"), () => {
        if (sure) return account.useSaved();
        // It throws away this phone's own progress, so ask once more.
        sure = true;
        use.setLabel(t("Tap again to replace"));
        this.say(t("This replaces the progress on this phone"), PAL.gold);
      }, true, "blue");
      this.saving = [...lines(t("Your Google account has saved progress:"), t("level {0}, {1} coins", saved.level, saved.coins)), use];
    } else
      this.saving = [
        ...lines(t("Sign in once and they come back"), t("by themselves after a reinstall.")),
        htmlButton(this, x, 296, 220, t("Sign in with Play Games"), () => void account.signIn(true), true, "blue"),
      ];
  }

  /** A button that changes a setting, then redraws the screen to show it. */
  private option(y: number, label: string, change: () => void) {
    htmlButton(this, GAME_W / 2, y, 220, label, () => {
      change();
      this.scene.restart();
    });
  }

  private say(s: string, color: string = PAL.ivory) {
    this.msg.setText(s).setColor(color);
  }
}
