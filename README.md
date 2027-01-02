# Tastefully Inappropriate

A men's lifestyle and entertainment site: cars, bourbon, barbecue, music, sports, tech, gaming, dogs, travel and relationships. Good taste, bad influence.

The pages are plain HTML, built from `content/` with Node and no packages:

```bash
node build.mjs
```

- **Add a story:** copy a file in `content/stories/`, edit it, add its name to `ORDER` in `build.mjs`, then build.
- **Change the look:** edit `styles.css`. Colors are on the first line.

Commit the built pages too. They are what the web host serves.

## Visitor stats

`stats.js` counts visits with Metricool, only on tastefullyinappropriate.com. See them in Metricool under the Tastefully Inappropriate brand. If you add or drop a service that sees visitor data, update the privacy page in `build.mjs`.

## The bar

**Visitor posts are off.** To turn them on, set `"posting": true` in `content/bar.json`, build, and follow the steps below.

Visitors rate a bottle and post about it. Nothing appears until you approve it at `/moderate.html`. It needs Netlify, because posts are kept in Netlify Blobs.

1. Import this repository in Netlify. The settings come from `netlify.toml`.
2. Add an environment variable named `BAR_ADMIN_KEY`: a long random password of 16 or more characters. Then redeploy.
3. Open `/moderate.html` and enter that key.

Bottles are in `content/bar.json`. The Cabernets use a `note` (price and rank) instead of `sales`; recheck them when Wine Spectator's next Top 100 comes out. Don't change an `id` once people have posted about it.

## The pit

Cooking times and woods are in `content/pit.json`. Check any temperature you change against the USDA chart linked on the page.

## Tech

News and awards are in `content/tech.json`. Give every item a date and a source link, and change `updated` when you edit it. It does not update itself.

## Gaming

GTA 6 status and news, other gaming news and release dates are in `content/gaming.json`. Keep rumors labeled as rumors, give every item a date and a source link, and change `updated` when you edit it. It does not update itself.

## Goldens

Breed facts and the unsafe cookout foods are in `content/goldens.json`, with the photo captions. Photos are in `images/dogs/`. This repository is public, so remove location data from a photo before adding it. The food list is safety advice, so check it against the ASPCA or a vet before changing it.

Visitors can send in photos of their own dogs. The form stays hidden until `BAR_ADMIN_KEY` is set in Netlify (see The bar). Photos are shrunk, stripped of location data and kept in Netlify Blobs, not in this repository. They appear right away. To take one down, open `/moderate.html`, enter your key and choose Remove. The page takes 40 photos a day and holds 200. To close uploads, delete `BAR_ADMIN_KEY` and redeploy, but note that `/moderate.html` needs it too.

## Email list

Visitors subscribe at the bottom of every page or at `/subscribe.html`, and take themselves off there too. Addresses are kept in Netlify Blobs, never in this repository. You write and send newsletters at `/moderate.html`. [Resend](https://resend.com) delivers them.

To turn sending on:

1. Make a Resend account, add your domain and copy the DNS records it gives you to wherever the domain's DNS is managed. Wait until Resend says it's verified.
2. Create an API key in Resend with sending access only.
3. In Netlify, add these environment variables, then redeploy. Never put them in this repository, which is public.
   - `RESEND_API_KEY`: the key from step 2
   - `MAIL_FROM`: for example `Tastefully Inappropriate <news@tastefullyinappropriate.com>`
   - `MAIL_ADDRESS`: a postal address, printed in every email. A PO box works and keeps your home address private.
   - `MAIL_REPLY_TO`: optional, an inbox you read

Then open `/moderate.html`, write, preview, send yourself a test, and send. It goes out 25 people at a time. If it stops, for example at Resend's daily limit, choose **Continue** later and nobody gets it twice. Every email has an unsubscribe link that updates the list here.

New subscribers get the welcome email in `content/welcome.json` once sending is on. Each address gets it once, ever, and it stops after 50 signups in a day to save room for the newsletter on Resend's free plan. People who signed up before sending was on don't get it.

US law (CAN-SPAM) requires a postal address and a working unsubscribe link in every newsletter. Previews share the real list, so remove any test address you add. Signups need `BAR_ADMIN_KEY` (see The bar) and stop at 500 a day.

## Books

The book list and the lessons from *Winning* are in `content/books.json`. Covers are in `images/books/`; a new book needs a `cover` file name its `height` at 300 wide, and its `amazon` ID (the ISBN-10 of a print edition).

## Share images

Links posted on LinkedIn, Facebook and X show `images/share.jpg` (1200x630). A page can use its own by passing `share` and `shareAlt` in `build.mjs`, as the jobs page does. Sites keep an old picture for a while, so refresh it with their own tools after a change.

## Jobs

The job search page is in `content/jobs.json`: the daily schedule, LinkedIn to-do list, courses, message templates and interview tips. `premium` is the LinkedIn referral link and `book` is the Amazon link. Replace the referral link when the offer ends. Checkmarks are kept in the visitor's own browser.

## Fitness and style

Workouts, the weekly plan, nutrition and diet scores are in `content/fitness.json`. Clothes are in `content/style.json`, with their drawings in `images/style/`. Recheck prices when you change its `updated` date.

## Travel and stocks

Destinations and new flights are in `content/travel.json` and stock picks are in `content/stocks.json`. Change the `updated` date when you check the numbers again. Keep the risks and the Anthropic disclosure on the stocks page.

## Sports

The calendar on the sports page is in `content/calendar.json`. Anything with an `until` date, here or in the gaming and tech files, hides itself the day after.

Scores come straight from ESPN's public scoreboard feed. They show today, then tomorrow, then yesterday, by the visitor's clock. Older games drop off. ESPN doesn't document or guarantee it.

Referral links go in `content/sportsbooks.json`. A sportsbook appears only once its `url` is filled in, and the ad disclosure appears with it.

## Rapid-try limits

Netlify's free and personal plans allow two `rateLimit` rules per site. They're on the two open public forms: email signup and dog photos. If you turn bar posting on, move one to `bar-post.mjs` or upgrade the plan. The admin pages rely on a long random key instead.

## Working locally

```bash
npm install
npm run dev
npm test
```
