# Todap iş paylaşım uygulaması

Todap derneğinin iç kullanımı için geliştirilen, gönüllülük temelli bir iş paylaşım ve takip aracı. İşler tanımlanır, gönüllüler işleri kendileri üstlenebilir ya da yetkili kişiler tarafından atanabilir. Geciken ve sahipsiz kalan işler görünür kılınır. İlk sürüm, telefonda rahat kullanılabilen mobil öncelikli bir PWA olarak geliştirilecektir.

Proje kapsamı, veri modeli ve iş kuralları için [docs/PROJECT.md](docs/PROJECT.md) dosyasına bak.

Arayüz (PWA) geliştirme adımları için [web/README.md](web/README.md) dosyasına bak.

## Canlı giriş e-postası

Üretimde `NODE_ENV=production` ile birlikte `APP_BASE_URL` uygulamanın gerçek HTTPS adresi, `EMAIL_FROM` doğrulanmış Resend alan adındaki gönderen adresi ve `RESEND_API_KEY` gönderim yetkili API anahtarı olarak yapılandırılmalıdır. Anahtarı yalnızca dağıtım ortamının gizli değişkenlerinde saklayın. Geliştirmede giriş bağlantısı ve kod konsola yazdırılır; Resend kullanılmaz.

Canlıya geçmeden önce ayrı test ortamında giriş bağlantısını, kodu ve e-posta teslimatını doğrulayın. Gönderim hataları sunucu günlüğüne yazılır; giriş isteğinin yanıtı e-posta adresinin kayıtlı olup olmadığını açıklamaz.

## Geri bildirim

Giriş yapmış kullanıcıların geri bildirim göndermesi için `FEEDBACK_EMAIL` alıcı adresini ve Resend için `EMAIL_FROM` ile `RESEND_API_KEY` değişkenlerini tanımlayın. Eksik ayarlarda uygulama çalışmaya devam eder, ancak geri bildirim gönderimi açık bir hata döndürür. Geri bildirimler veritabanında saklanmaz. Kullanıcı başına 15 dakikada en fazla 5 gönderim denemesi kabul edilir; sınır her sunucu sürecinde bellekte tutulur ve yeniden başlatmada sıfırlanır. Geliştirmede de yapılandırılmışsa Resend üzerinden gerçek e-posta gönderilir; testlerde sahte gönderim kullanın.

## Bu sunucudaki canlı yayın

Canlı `todap-mobil` uygulaması bu deponun bir üst dizinindeki [compose.mobil.yml](../compose.mobil.yml) ile yönetilir. API imajı bu depodan derlenir. PostgreSQL, yalnızca uygulamanın iç Docker ağına bağlı `db` servisidir; host portu yayımlanmaz ve veriler `isler-postgres-data` adlı kalıcı Docker volume'ünde tutulur.

Uygulama veritabanı bağlantısını üst dizindeki `.env.isler-local-db` dosyasından alır. Migration'lar otomatik çalıştırılmaz; migration çalıştırırken üst dizindeki `.env.isler-migration` içindeki veritabanı sahibi bağlantısı kullanılır. Uygulama ise ayrı ve sınırlı yetkili `todap_app` rolünü kullanır. Bu dosyaları ve sırları depoya eklemeyin.

Docker volume'ü konteyner yeniden oluşturulmasına karşı kalıcılık sağlar, ancak host arızasına karşı yedek değildir. Bu sunucu için otomatik, sunucu dışı veritabanı yedeği henüz yapılandırılmamıştır.

## Render alternatifi

Render'da mevcut sitenin servisinden ayrı bir Node web servisi kullanın. Depo kökünden çalışacak şekilde Root Directory alanını boş bırakın ve `master` dalını seçin:

```sh
# Build Command
npm ci --include=dev --prefix server && npm ci --include=dev --prefix web && npm run build --prefix web && npm run build --prefix server

# Start Command
npm start --prefix server
```

Üretimde sunucu `web/dist` klasöründen arayüzü ve aynı adreste `/api` uçlarını sunar. Eksik arayüz derlemesi sunucunun başlamasını engeller. Render ortamında `NODE_ENV=production`, `DATABASE_URL`, `SESSION_SECRET`, `APP_BASE_URL`, `RESEND_API_KEY` ve `EMAIL_FROM` tanımlanmalıdır; `PORT` Render tarafından sağlanır. `APP_BASE_URL` kullanıcıların uygulamaya eriştiği HTTPS adresi olmalıdır. Migration'lar ve seed bu komutlarla otomatik çalıştırılmaz.

Canlıya açmadan önce Render'ın ters proxy yapılandırması ve IP başına giriş isteği sınırı doğrulanmalıdır. Aksi halde farklı kullanıcılar aynı IP üzerinden sınırlanabilir. `trust proxy` değeri proxy zinciri doğrulanmadan etkinleştirilmemelidir.

`TRUST_PROXY_HOPS` varsayılan olarak `0`'dır. Yalnızca uygulamaya doğrudan erişimin engellendiği ve önünde tam olarak bir güvenilir ters proxy bulunduğu doğrulanırsa `1` olarak ayarlayın. Daha fazla proxy veya farklı erişim yolları varsa bu ayarı kullanmadan önce gerçek zinciri ve istemci IP'sini ayrıca doğrulayın. Bu ortam değişkeni yalnızca `0` veya `1` kabul eder.
