/**
 * The privacy policy linked from the Google Play listing, served at /privacy
 * (English) and /gizlilik (Turkish). Keep it in step with what the app and server
 * really store: the Play Data safety form is filled in from the same facts.
 *
 * CONTACT_EMAIL (env) is shown as the contact address. Without it the page points
 * to the developer email on the app's Google Play page.
 */

const UPDATED = { en: "22 December 2026", tr: "22 Aralık 2026" };

function contact(lang: "en" | "tr", email: string | undefined): string {
  if (email) return `<a href="mailto:${esc(email)}">${esc(email)}</a>`;
  return lang === "en"
    ? "the developer email address shown on the app's Google Play page"
    : "uygulamanın Google Play sayfasındaki geliştirici e-posta adresi";
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const EN = (mail: string) => `
<h1>The AoB's Okey: privacy policy</h1>
<p class="meta">Last updated ${UPDATED.en} · <a href="../gizlilik/">Türkçe</a></p>
<p>The AoB's Okey ("the game") is an Okey tile game for Android. "We" means its developer. This policy explains what the game stores, why, and what you can do about it. The game has no ads, no analytics or tracking tools, and does not ask for your location, contacts, camera, microphone or files.</p>

<h2>What the game stores</h2>
<ul>
<li><b>Player ID.</b> On first launch the game makes a random ID on your phone. It is not your phone's hardware ID or advertising ID. The game server uses it to keep your coins and items.</li>
<li><b>Google Play Games ID.</b> If you are signed in to Google Play Games, the server stores your Play Games player ID with your player ID, so your coins and items come back after you reinstall. The game does not get your email address, and does not store your Play Games name or picture.</li>
<li><b>Nickname.</b> The name you type to play online (letters and numbers only). Other players at your table see it. If you don't type one, you play as "PLAYER".</li>
<li><b>Game progress.</b> Coins, experience and level, rounds played and won, items you own and use (tile, table and rack styles), and when you last collected a daily reward. Other players at your table see the styles you use.</li>
<li><b>Purchases.</b> When you buy coins, Google Play gives the game a purchase token and the product ID. The server checks them with Google and stores the token so each purchase is credited once. Your payment details are handled by Google; the game never sees them.</li>
<li><b>Reports.</b> If you report a player's nickname, the server stores your player ID and nickname, the reported player's ID and nickname, and the time. They are used only to review and block offensive nicknames.</li>
<li><b>On your phone.</b> Your nickname, player ID, a copy of your progress, your sound, screen and language settings, and unfinished purchases are kept in the app's own storage. Uninstalling the game or clearing its data removes them from the phone. If backup is on in your Android settings, Google may keep a copy in your Google account.</li>
</ul>
<p>Online play goes through our game server. To connect, your IP address reaches the server and its hosting provider, as with any internet service. The game does not save it with your player data.</p>

<h2>Why</h2>
<p>Only to run the game: to seat you at tables, keep your coins and items, deliver purchases, and keep nicknames clean. We do not sell your data and do not use it for advertising.</p>

<h2>Who else gets it</h2>
<ul>
<li><b>Other players</b> see your nickname and the styles you use while you share a table.</li>
<li><b>Google</b> receives purchase tokens so the server can verify purchases (Google Play Billing), and signs you in to Google Play Games. Google's own privacy policy applies to Google Play.</li>
<li><b>Our hosting provider</b> runs the server that stores the data above, on our behalf.</li>
</ul>
<p>We may share data if the law requires it.</p>

<h2>Security and retention</h2>
<p>The game talks to the server over an encrypted connection (TLS). Player data is kept while the game's online service runs, so your coins and items stay with you. Reports are kept as long as needed to moderate nicknames.</p>

<h2>Deleting your data</h2>
<p>To have your online data deleted, email ${mail} with the subject "Delete my data" and the nickname you use. We will delete the matching profile, purchase records and reports within 30 days, and tell you when it is done. Coins and items in a deleted profile cannot be restored. To delete what is on your phone, uninstall the game or clear its storage.</p>

<h2>Children</h2>
<p>The game is not made for children under 13 and we do not knowingly collect data from them. If you think a child has used the game, contact us and we will delete the data.</p>

<h2>Changes</h2>
<p>If this policy changes, the new version will be posted here with a new date.</p>

<h2>Contact</h2>
<p>Questions: ${mail}.</p>
`;

const TR = (mail: string) => `
<h1>The AoB's Okey: gizlilik politikası</h1>
<p class="meta">Son güncelleme ${UPDATED.tr} · <a href="../privacy/">English</a></p>
<p>The AoB's Okey ("oyun"), Android için bir Okey oyunudur. "Biz", oyunun geliştiricisidir. Bu politika oyunun neleri sakladığını, neden sakladığını ve bu konuda neler yapabileceğini anlatır. Oyunda reklam, analiz ya da takip aracı yoktur. Oyun konumunu, rehberini, kameranı, mikrofonunu veya dosyalarını istemez.</p>

<h2>Oyun neleri saklar</h2>
<ul>
<li><b>Oyuncu kimliği.</b> Oyun ilk açıldığında telefonunda rastgele bir kimlik üretir. Bu, telefonunun donanım kimliği ya da reklam kimliği değildir. Oyun sunucusu jetonlarını ve eşyalarını bununla tutar.</li>
<li><b>Google Play Games kimliği.</b> Google Play Games'te oturumun açıksa sunucu Play Games oyuncu kimliğini oyuncu kimliğinle birlikte saklar. Böylece oyunu yeniden kurduğunda jetonların ve eşyaların geri gelir. Oyun e-posta adresini almaz; Play Games adını ve resmini saklamaz.</li>
<li><b>Takma ad.</b> Çevrim içi oynamak için yazdığın ad (yalnızca harf ve rakam). Masandaki diğer oyuncular onu görür. Ad yazmazsan "PLAYER" olarak oynarsın.</li>
<li><b>Oyun ilerlemesi.</b> Jetonlar, deneyim ve seviye, oynanan ve kazanılan eller, sahip olduğun ve kullandığın eşyalar (taş, masa ve ıstaka görünümleri) ve günlük ödülü en son ne zaman aldığın. Masandaki oyuncular kullandığın görünümleri görür.</li>
<li><b>Satın almalar.</b> Jeton aldığında Google Play oyuna bir satın alma anahtarı ve ürün kimliği verir. Sunucu bunları Google ile doğrular ve her satın almanın bir kez yüklenmesi için anahtarı saklar. Ödeme bilgilerin Google'dadır; oyun onları hiç görmez.</li>
<li><b>Şikâyetler.</b> Bir oyuncunun takma adını şikâyet edersen sunucu senin kimliğini ve adını, şikâyet edilen oyuncunun kimliğini ve adını ve zamanı saklar. Bunlar yalnızca uygunsuz adları incelemek ve engellemek için kullanılır.</li>
<li><b>Telefonunda.</b> Takma adın, oyuncu kimliğin, ilerlemenin bir kopyası, ses, ekran ve dil ayarların ve tamamlanmamış satın almalar uygulamanın kendi deposunda tutulur. Oyunu kaldırmak ya da verilerini silmek bunları telefondan siler. Android ayarlarında yedekleme açıksa Google, hesabında bir kopya tutabilir.</li>
</ul>
<p>Çevrim içi oyun, oyun sunucumuz üzerinden yürür. Bağlanırken IP adresin, her internet hizmetinde olduğu gibi sunucuya ve barındırma sağlayıcısına ulaşır. Oyun bunu oyuncu verilerinle birlikte kaydetmez.</p>

<h2>Neden</h2>
<p>Yalnızca oyunu çalıştırmak için: seni masalara oturtmak, jetonlarını ve eşyalarını tutmak, satın almaları yüklemek ve takma adları temiz tutmak. Verilerini satmayız ve reklam için kullanmayız.</p>

<h2>Başka kimler görür</h2>
<ul>
<li><b>Diğer oyuncular</b> aynı masadayken takma adını ve kullandığın görünümleri görür.</li>
<li><b>Google</b>, sunucunun satın almaları doğrulayabilmesi için satın alma anahtarlarını alır (Google Play Faturalandırma) ve Google Play Games girişini yapar. Google Play için Google'ın kendi gizlilik politikası geçerlidir.</li>
<li><b>Barındırma sağlayıcımız</b>, yukarıdaki verileri saklayan sunucuyu bizim adımıza çalıştırır.</li>
</ul>
<p>Yasa gerektirirse verileri paylaşabiliriz.</p>

<h2>Güvenlik ve saklama süresi</h2>
<p>Oyun sunucuyla şifreli bir bağlantı (TLS) üzerinden konuşur. Oyuncu verileri, jetonların ve eşyaların seninle kalsın diye oyunun çevrim içi hizmeti sürdükçe saklanır. Şikâyetler, takma adları denetlemek için gerektiği sürece saklanır.</p>

<h2>Verilerini silmek</h2>
<p>Çevrim içi verilerinin silinmesi için ${mail} adresine "Verilerimi sil" konulu ve kullandığın takma adı içeren bir e-posta gönder. Eşleşen profili, satın alma kayıtlarını ve şikâyetleri 30 gün içinde siler ve sana haber veririz. Silinen profildeki jetonlar ve eşyalar geri getirilemez. Telefonundaki verileri silmek için oyunu kaldır ya da depolama alanını temizle.</p>

<h2>Çocuklar</h2>
<p>Oyun 13 yaşından küçük çocuklar için yapılmamıştır ve onlardan bilerek veri toplamayız. Bir çocuğun oyunu kullandığını düşünüyorsan bize yaz, verileri sileriz.</p>

<h2>Değişiklikler</h2>
<p>Bu politika değişirse yeni sürüm yeni tarihle burada yayımlanır.</p>

<h2>İletişim</h2>
<p>Sorular için: ${mail}.</p>
`;

const STYLE = `body{font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;max-width:720px;margin:0 auto;padding:24px 20px 60px;color:#1b1424;background:#f6eedb}
h1{font-size:26px;line-height:1.25;color:#1b4d37}h2{font-size:19px;margin-top:28px;color:#1b4d37}.meta{color:#5b5466}a{color:#2459b8}li{margin:6px 0}`;

export function privacyPage(lang: "en" | "tr", email = process.env.CONTACT_EMAIL?.trim() || undefined): string {
  const mail = contact(lang, email);
  const body = lang === "en" ? EN(mail) : TR(mail);
  const title = lang === "en" ? "Privacy policy · The AoB's Okey" : "Gizlilik politikası · The AoB's Okey";
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${STYLE}</style></head><body>${body}</body></html>`;
}

/** Answers /privacy and /gizlilik. Returns false for any other path. */
export function handlePrivacy(url: string | undefined, res: import("node:http").ServerResponse): boolean {
  const path = (url ?? "").split("?")[0]!.replace(/\/+$/, "");
  const lang = path === "/privacy" ? "en" : path === "/gizlilik" ? "tr" : null;
  if (!lang) return false;
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600" });
  res.end(privacyPage(lang));
  return true;
}
