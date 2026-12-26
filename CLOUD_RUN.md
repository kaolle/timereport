# Tidrapporten i Cloud Run via GitHub

Samma byggupplägg som WeatherService: Cloud Build kör tester, Google Buildpacks
bygger en Java-container och Cloud Run uppdateras med den nya bilden. Här används
GitHub, Java 21 och Maven. Databasen ligger i Neon och mejlen skickas via Brevo.
Ingen GitHub Actions-workflow eller Dockerfile behövs för detta flöde.

## 1. Förbered Google Cloud

Välj projektet där Tidrapporten ska köras. Aktivera **Cloud Run Admin API**,
**Cloud Build API**, **Artifact Registry API** och **Secret Manager API**.

Skapa ett **Docker-repository** i Artifact Registry:

| Inställning | Värde                                                   |
|-------------|---------------------------------------------------------|
| Namn        | `cloud-run-source-deploy` (eller återanvänd befintligt) |
| Region      | `europe-west3` (Frankfurt, nära Neon i `eu-central-1`)  |
| Format      | Docker                                                  |

Skapa två tjänstekonton under **IAM & Admin → Service Accounts**:

| Konto                | Behörigheter                                                                                                                                                    |
|----------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `timereport-build`   | Artifact Registry Writer på repositoryt; Logs Writer i projektet; Cloud Run Developer på tjänsten när den skapats; Service Account User på `timereport-runtime` |
| `timereport-runtime` | Secret Manager Secret Accessor på runtime-secrets nedan                                                                                                         |

Den användare som skapar/kör triggern behöver Cloud Build Editor och rätt att använda
byggkontot (`iam.serviceAccounts.actAs`, ingår i Service Account User). Den som skapar
Cloud Run-tjänsten behöver även rätt att driftsätta och använda runtime-kontot.
Byggkontot behöver inte kunna läsa produktionshemligheter. Använd inga nedladdade
service account-nycklar i GitHub.

## 2. Lägg upp secrets och förbered Neon

Skapa följande i **Secret Manager**. Värdena anges där, aldrig i Git eller byggvariabler.

| Secret                     | Innehåll                                      |
|----------------------------|-----------------------------------------------|
| `timereport-db-password`   | Lösenordet till Neon-rollen                   |
| `timereport-smtp-password` | Brevos SMTP-nyckel                            |
| `timereport-jwt-private`   | Hela `private.pem`, inklusive BEGIN/END-rader |
| `timereport-jwt-public`    | Hela `public.pem`, inklusive BEGIN/END-rader  |
| `timereport-mail-outbox-key` | Base64-kodad 32-byte AES-nyckel från `openssl rand -base64 32` |
| `timereport-mail-dispatch-token` | Slumpad token från `openssl rand -hex 32` |

Välj explicita versionsnummer när secrets kopplas till tjänsten, exempelvis `1`.
Det gör att en ny secret-version inte byter nycklar under en redan körande revision.

I Neon: öppna **Connect**, välj databasen `timereport` och rollen som äger databasen,
och stäng av **Connection pooling**. Kopiera det direkta hostnamnet utan `-pooler`.
Flyway skapar tabellerna vid första starten; rollen behöver kunna skapa dem.
Neon kräver TLS. JDBC-adressen nedan använder Javas certifikatlager och kontrollerar
både servercertifikat och hostnamn. Använd inte en full `postgresql://user:password@...`-sträng
som `DB_URL`: använd JDBC-format och separata inloggningsuppgifter.

## 3. Koppla GitHub och bygg första bilden

1. Se till att ändringarna finns i GitHub-repot `kaolle/timereport`.
2. Öppna **Cloud Build → Triggers → Connect repository**. Anslut GitHub och ge
   Google Cloud Build GitHub-appen åtkomst till detta repo. Om konsolen visar
   **Repositories → 2nd gen**, skapa GitHub-anslutningen där först och länka repot.
3. Skapa triggern `timereport-main` i `europe-west3`. Välj **Push to a branch**,
   repo `kaolle/timereport` och branch-regex `^main$`.
4. Välj **Cloud Build configuration file (YAML or JSON)**, plats **Repository**,
   fil **`cloudbuild.yaml`** och tjänstekonto **`timereport-build`**.
5. Ange substitutionerna nedan. Sätt **`_DEPLOY=false` för första bygget** och kör
   triggern manuellt via **Run**. Tester och bildbygge körs, men ingen app startas ännu.

| Substitution  | Värde                       |
|---------------|-----------------------------|
| `_REGION`     | `europe-west3`              |
| `_REPOSITORY` | `cloud-run-source-deploy`   |
| `_SERVICE`    | `timereport`                |
| `_DEPLOY`     | `false` först, sedan `true` |

Cloud Build sätter `PROJECT_ID` och `BUILD_ID` automatiskt. Bilden finns efter bygget på:

```text
europe-west3-docker.pkg.dev/PROJECT_ID/cloud-run-source-deploy/timereport:BUILD_ID
```

Backendtester använder en tillfällig PostgreSQL-container. JavaScript- och
Playwright-tester körs innan bilden byggs. Bygget använder inga Neon-/Brevo-uppgifter
och kontaktar inte produktionsdatabasen. Buildpacks får en separat källkatalog med
enbart Maven-filer och `src`; lokala env-filer och JWT-nycklar följer inte med.

## 4. Skapa Cloud Run-tjänsten

Välj **Cloud Run → Create service → Deploy one revision from an existing container image**.
Välj bilden från första bygget. GitHub-kopplingen hanteras redan av Cloud Build-triggern.

| Inställning                   | Startvärde                                              |
|-------------------------------|---------------------------------------------------------|
| Service name / region         | `timereport` / `europe-west3`                           |
| Authentication                | Require authentication under den första konfigurationen |
| Service account               | `timereport-runtime`                                    |
| Container port                | `8080`                                                  |
| Container command / arguments | Lämna tomma; Buildpacks anger startkommandot            |
| CPU / minne                   | 1 vCPU / 512 MiB                                        |
| Billing                       | Request-based                                           |
| Min/max instances             | 0 / 2                                                   |
| Concurrency                   | 20                                                      |
| Ingress                       | All                                                     |

Appen använder Quarkus standardport **8080**. Ange ingen egen `PORT`-miljövariabel.
Cloud Run injicerar `PORT` automatiskt, men appen behöver inte läsa den eftersom
containerporten också är 8080.

Under **Variables & Secrets**, lägg in följande vanliga miljövariabler:

| Variabel                           | Värde                                                                                                                             |
|------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------|
| `PUBLIC_URL`                       | Tillfälligt `https://setup.invalid`; ersätt i nästa steg                                                                          |
| `DB_URL`                           | `jdbc:postgresql://DIN_DIREKTA_NEON_HOST:5432/timereport?sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory` |
| `DB_USERNAME`                      | Neon-rollen, exempelvis `timereport-role`                                                                                         |
| `DB_POOL_MAX_SIZE`                 | `4`                                                                                                                               |
| `SMTP_HOST`                        | `smtp-relay.brevo.com`                                                                                                            |
| `SMTP_PORT`                        | `587`                                                                                                                             |
| `SMTP_USERNAME`                    | Login-värdet från Brevo                                                                                                           |
| `MAIL_FROM`                        | `noreply@potatisblomman.se`, verifierad i Brevo                                                                                   |
| `AUTH_EMAIL_VERIFICATION_REQUIRED` | `true` som standard; sätt tillfälligt `false` för att skapa konto med e-post och lösenord direkt                                  |

Under **Variables & Secrets → Reference a secret**, koppla följande
**miljövariabler från Secret Manager**:

| Miljövariabel     | Secret                     |
|-------------------|----------------------------|
| `DB_PASSWORD`     | `timereport-db-password`   |
| `SMTP_PASSWORD`   | `timereport-smtp-password` |
| `JWT_PRIVATE_KEY` | `timereport-jwt-private`   |
| `JWT_PUBLIC_KEY`  | `timereport-jwt-public`    |
| `MAIL_OUTBOX_KEY` | `timereport-mail-outbox-key` |
| `MAIL_DISPATCH_TOKEN` | `timereport-mail-dispatch-token` |

Välj ett explicit versionsnummer för varje secret. JWT-värdena ska vara hela PEM-texter
med BEGIN/END-rader och riktiga radbrytningar, utan extra citattecken eller bokstavliga `\n`.
Appen kontrollerar vid uppstart att nycklarna är ett matchande RSA-par med minst 2048 bitar.

Inga JWT-volymer behövs. Om tjänsten redan använder JWT-secrets med miljövariabelnamnen
`JWT_PRIVATE_KEY_PATH` och `JWT_PUBLIC_KEY_PATH`, byt namnen till `JWT_PRIVATE_KEY` och
`JWT_PUBLIC_KEY` när den nya appversionen deployas. Behåll samma secrets och nyckelvärden.
Ta bort gamla JWT-sökvägsvariabler och eventuella JWT-volymmonteringar när du väljer värden;
appen avvisar blandad konfiguration. `_PATH`-variablerna finns kvar för lokala PEM-filer,
se README.

Valfri HTTP-startup probe: port `8080`, path `/q/health/started`, period `10` sekunder,
timeout `5` sekunder, failure threshold `24`. Använd `/q/health/live` för eventuell
liveness probe, inte databasberoende `/q/health/ready` som kan påverkas när Neon vaknar.

Skapa tjänsten. Kopiera dess HTTPS-URL och välj **Edit & deploy new revision**:
ändra `PUBLIC_URL` till exakt denna URL utan avslutande `/`. När revisionen är klar,
välj **Allow public access** i tjänstens säkerhetsinställningar. Webbsidan och
inloggnings-API:t behöver vara publika; affärs-API:erna kräver fortfarande appens JWT.
`setup.invalid` används bara för uppstarten: testa inga mejlflöden innan adressen ändrats.
När `AUTH_EMAIL_VERIFICATION_REQUIRED=false` skapas kontot som verifierat och användaren
loggas in direkt. E-postadressen används fortfarande som inloggningsnamn. Eftersom ägandet
av adressen då inte kontrolleras bör läget bara användas tillfälligt; återställ `true` efter
att du har skapat kontot och deploya en ny revision.

**Inför utrullningen av mejlkön:** lägg till de två nya secrets ovan på den befintliga
Cloud Run-tjänsten innan nästa image deployas. Start av den nya versionen kräver båda
värdena. Låt samma AES-nyckel ligga kvar i senare revisioner medan köade mejl finns.
När ett mejl läggs i kön försöker appen skicka det direkt efter lyckad databas-commit,
innan HTTP-anropet avslutas. Vid SMTP-fel ligger mejlet kvar för automatiska återförsök
(ett första försök och högst tre omförsök). Begränsa SMTP-väntan i produktion till
15 sekunder så att användarens anrop inte blockeras längre än nödvändigt.

Skapa dessutom ett **Cloud Scheduler**-jobb i samma projekt med HTTP-metoden `POST`,
schemat `*/30 * * * *` (var 30:e minut) och målet
`https://DIN-PUBLIC_URL/internal/mail/dispatch`. Sätt headern
`X-Mail-Dispatch-Token` till exakt samma värde som `MAIL_DISPATCH_TOKEN` och begränsa
åtkomsten till jobbets konfiguration. Välj en HTTP-timeout på minst 60 sekunder och
testa jobbet manuellt. Tjänstens publika åtkomst behövs fortfarande för webbsidan;
det interna anropet kontrollerar den separata tokenen. Cloud Run med begärandebaserad
CPU och noll minimiinstanser behöver denna väckning för återförsök och för mejl som
inte hann skickas direkt. Verifierings- och återställningslänkar gäller i två timmar,
så omförsöken hinner ske inom giltighetstiden. Det lokala utvecklingsläget tömmer kön
var femte sekund som reserv.
Vid uppgradering av ett befintligt system: deploya direktutskicket först, verifiera det
med ett testmejl och ändra därefter Scheduler-jobbet från varje minut till var 30:e minut.

Skapa ett **separat Cloud Scheduler-jobb för rensning** med HTTP-metoden `POST`,
schemat `0 3 * * *` och tidszonen `Etc/UTC`. Målet är
`https://DIN-PUBLIC_URL/internal/mail/cleanup`. Sätt samma
`X-Mail-Dispatch-Token`-header som på dispatch-jobbet. Rensningen tar bort endast
`SENT`, `FAILED`, `EXPIRED` och `CANCELLED` 60 dagar efter `completed_at`; väntande
eller pågående mejl påverkas inte. Svaret innehåller `deleted` och en INFO-loggrad
visar antal borttagna även när det är noll. Testa jobbet manuellt efter deployment.
Ett upprepat anrop är säkert: redan borttagna rader kan inte tas bort igen.
Aktivera Cloud Scheduler API i projektet om den ännu inte är aktiverad.

## 5. Slå på automatisk deployment och verifiera

Ge byggkontot Cloud Run Developer på den skapade tjänsten. Ändra triggerns
`_DEPLOY` till `true`. Nästa push till `main` kör tester, bygger en unik image och
uppdaterar tjänsten. Deploymentsteget kräver en befintlig tjänst och bevarar dess
miljövariabler, secrets, runtime-konto, resurser, skalning och åtkomstinställningar.

Kontrollera först `/q/health/ready` och sedan registrering, bekräftelsemejl, inloggning,
sidomladdning/refresh-token, lösenordsåterställning, tidregistrering, rapport och offline-synk.
Kontrollera att flytten till ett nytt ursprung inte lämnar osynkade tider i localhost;
webbläsarlagring delas inte mellan ursprung. Lokala databasposter flyttas inte automatiskt.

Cloud Run kan starta extra instanser under en utrullning. Anpassa poolstorlek och maxantal
instanser till Neons anslutningsgräns; 4 anslutningar per instans är startvärdet här.
En första begäran kan ta längre tid när både Cloud Run och Neon har gått i vila.
Schemalagda hälsopingar till databasen kan motverka Neons vila.

Flyway kör oföränderliga migreringar vid start. Ändra aldrig redan använda SQL-filer.
V13 skapar abonnemangstabeller och ger det befintliga `kaolle@gmail.com`-kontot
spårbar ägaråtkomst. Varje Stripe-abonnemang får en egen historikrad så att en
återvändande kund kan starta ett nytt abonnemang efter en obetald period.
Verifiera grant-raden efter deployment enligt
[SUBSCRIPTION_OWNER_ACCESS.md](SUBSCRIPTION_OWNER_ACCESS.md). Låt
`SUBSCRIPTION_ENFORCE_INVOICE_ACCESS=true` vara påslagen för att neka obetalda
konton åtkomst. Standardvärdet är nu `true`; ta bort eventuella äldre `false`-värden.
`SUBSCRIPTION_INVOICING_OWNER_ONLY=true` är på som standard under testperioden.
Den reserverar Fakturering för konton med aktiv `OWNER`-behörighet. Andra användare
kan registrera tid och ser en ”kommer snart”-vy om de saknar teståtkomst.
`SUBSCRIPTION_SANDBOX_BUYER_ACCOUNT_IDS` måste innehålla varje konto som ska kunna
köpa via Stripe i sandbox, inklusive ägarkonton som vill göra ett testköp. Kravet
gäller även när ägarspärren för Fakturering är avstängd. Under utrullningen får
testkontona öppna Fakturering när Checkout är aktiverat och de har en betald
period eller giltig respittid efter en misslyckad förnyelse.
Kontrollera att `kaolle@gmail.com` har en aktiv grant innan denna revision driftsätts;
annars blir även ditt konto spärrat. Sätt flaggan till `false` först vid lansering.
Avtalsversion 2026-12-26 ingår i bygget. V25 skapar den separata listan
över underbiträden. Kontrollera `/api/terms` och `/api/subprocessors` efter
driftsättning. Ändringar publiceras under **Administration** utan ny revision.
Kunden godkänner villkoren under **Konto → Allmänna villkor och biträdesavtal**
före ett nytt köp. Se README för prioritet mellan publicerade och inbyggda villkor.

V14 lägger till spårning av Checkout-sessioners giltighet och färdigbehandlade köp.
Den nya Stripe-integrationen är avstängd med `SUBSCRIPTION_CHECKOUT_ENABLED=false`.
V15 lägger till databasroller och V16 lägger till prismodeller och valda månads-/årspriser.
Ge ditt konto rollen `admin` via SQL och skapa testpriser med momssats i menyn
**Administration**, enligt [SUBSCRIPTION_PRICING_ADMIN.md](SUBSCRIPTION_PRICING_ADMIN.md).
Tjänsten skapar Stripe-id:n och lagrar dem i databasen. `STRIPE_PRICE_MONTHLY`,
`STRIPE_PRICE_YEARLY` och `STRIPE_TAX_RATE` används inte längre och kan tas bort
från Cloud Run efter uppgraderingen. Konfigurera `STRIPE_PORTAL_CONFIGURATION`
som vanlig miljövariabel för kundportalen med planbyte avstängt. Lägg `STRIPE_SECRET_KEY`
(`sk_test_...`) i Secret Manager och ge runtime-kontot åtkomst. Prisadministration
kan förberedas med Checkout avstängd. Använd aldrig en
live-nyckel i etapp 2; koden avvisar den. Verifierade betalhändelser i etapp 3 lagrar betalda perioder, men
ägarbegränsningen gäller fortfarande under sandbox-utrullningen. Behåll
`SUBSCRIPTION_ENFORCE_INVOICE_ACCESS=true` även när ägarbegränsningen stängs av.
En återgång till föregående Cloud Run-revision återställer bara programmet, inte databasen.
Håll därför migreringar kompatibla med föregående revision och ordna backup före skarp drift.
Kvarvarande infrastrukturarbete finns i [INFRA_TODO.md](INFRA_TODO.md), inklusive
backuper och klient-IP bakom Cloud Runs proxy.

## Referenser

- [Cloud Build och kontinuerlig Cloud Run-deployment](https://docs.cloud.google.com/run/docs/manually-set-up-continuous-deployment)
- [Google Buildpacks för Java](https://docs.cloud.google.com/docs/buildpacks/java)
- [Byggvariabler](https://docs.cloud.google.com/docs/buildpacks/service-specific-configs)
- [Secret Manager i Cloud Run](https://docs.cloud.google.com/run/docs/configuring/services/secrets)
- [Neon-anslutningar](https://neon.com/docs/get-started/connect-neon)

## Fakturamejl

Fakturor använder samma Brevo SMTP-anslutning som kontomejl. Ange vid behov
`INVOICE_MAIL_FROM=fakturor@potatisblomman.se` som vanlig miljövariabel på Cloud Run;
adressen ska tillhöra en autentiserad domän och godkännas av Brevo. Utan variabeln
används `MAIL_FROM`. Fakturamejl visas som **Företagsnamn via Tidrapporten**, med
företagets e-post under Ditt företag som Reply-To. Inga nya SMTP-nycklar krävs.
Flyway V8 lägger till utskicks- och betalstatus utan att ändra utfärdade fakturor.
Flyway V11 lagrar mejl i en krypterad kö. Nyckeln behövs även för kontoverifiering och
återställning. Avslutade köposter behåller bara status; innehållet rensas.
SENT i appen avser SMTP-acceptans; kontrollera leverans och studsar i Brevo.

## Etapp 3: Stripe-händelser och avstämning

V17–V18 lägger till betalningsavstämning och förnyelsepåminnelser.
Följ [SUBSCRIPTION_WEBHOOKS.md](SUBSCRIPTION_WEBHOOKS.md) för webhook-hemligheten
och [SUBSCRIPTION_MAINTENANCE.md](SUBSCRIPTION_MAINTENANCE.md) för Scheduler.
Behåll ägarbegränsningen och betalspärrens befintliga flaggor under testningen.
