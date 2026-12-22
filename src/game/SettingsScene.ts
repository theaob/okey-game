import Phaser from "phaser";
import { account } from "./account";
import { onBack } from "./back";
import { type HtmlText, htmlButton, htmlText } from "./html";
import { lang, t, tMsg } from "./i18n";
import { domInput } from "./input";
import { PAL } from "./palette";
import { saveSettings, settings } from "./settings";
import { GAME_W, tableKey } from "./textures";
import { centerOnTallScreens, fitCamera, topY } from "./ui";

/** Sound, looks, language, and the code that brings progress back after a reinstall. */
export class SettingsScene extends Phaser.Scene {
  private msg!: HtmlText;
  private codeRow: { destroy(): void }[] = [];

  constructor() {
    super("settings");
  }

  create() {
    fitCamera(this);
    account.connect();
    this.codeRow = [];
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
    htmlText(this, x, 244, t("Write this code down. After reinstalling,"), { size: 10, color: PAL.hint });
    htmlText(this, x, 257, t("enter it here to get everything back."), { size: 10, color: PAL.hint });
    this.showCode();

    htmlText(this, x, 366, t("Have a code from before?"), { size: 11, color: PAL.hint });
    const input = domInput(this, x, 392, 220, t("YOUR CODE"), "", 14);
    let sure = false;
    const restore = htmlButton(this, x, 432, 220, t("Restore"), () => {
      const code = input.value.replace(/ /g, "");
      if (code.length !== 12) return this.say(t("Codes have 12 letters and numbers"), PAL.danger);
      if (!sure) {
        // It throws away this phone's own progress, so ask once more.
        sure = true;
        restore.setLabel(t("Tap again to replace"));
        return this.say(t("This replaces the progress on this phone"), PAL.gold);
      }
      sure = false;
      restore.setLabel(t("Restore"));
      this.say("");
      account.restore(code);
    }, true, "blue");
    input.addEventListener("input", () => {
      sure = false;
      restore.setLabel(t("Restore"));
    });
    input.addEventListener("keydown", (e) => e.key === "Enter" && input.blur());

    this.msg = htmlText(this, x, 470, "", { size: 10 });
    const off = [
      account.onChange(() => this.showCode()),
      account.onNotice((m) => this.say(m, PAL.gold)),
      account.onError((m) => this.say(tMsg(m), PAL.danger)),
    ];
    this.events.once("shutdown", () => off.forEach((fn) => fn()));
  }

  /** The code with a copy button, or a button to fetch it. */
  private showCode() {
    for (const o of this.codeRow) o.destroy();
    const x = GAME_W / 2;
    const code = account.recovery;
    if (!code) {
      this.codeRow = [htmlButton(this, x, 292, 220, t("Show my code"), () => account.askRecovery())];
      return;
    }
    this.codeRow = [
      htmlText(this, x, 279, code, { size: 19, weight: 900, spacing: 0.06 }),
      htmlText(this, x, 297, t("Keep it private: it opens your account"), { size: 9, color: PAL.hint }),
      htmlButton(this, x, 324, 220, t("Copy code"), () => {
        const failed = () => this.say(t("Couldn't copy. Please write it down"), PAL.danger);
        if (!navigator.clipboard) return failed();
        navigator.clipboard.writeText(code).then(() => this.say(t("Code copied"), PAL.gold), failed);
      }),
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
