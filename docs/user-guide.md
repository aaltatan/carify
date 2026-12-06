# User guide

How to use Carify once it's installed. To get it, see [install-desktop.md](install-desktop.md)
(Windows) and [install-android.md](install-android.md) (Android 7.0 or newer).

## The basics

- **Garage:** the first screen lists your cars and how many items are due on each. **Add car**
  needs only make, model and year; everything else (VIN, plate, specification, tires, insurance
  and registration, purchase info) is optional and can be added later in the car's profile. A car
  you no longer use can be **archived** (and restored from the archived list). Nothing is ever
  really deleted.
- **Maintenance:** each car starts with a preset schedule of the usual periodic services: oil,
  air, cabin and fuel filters, spark plugs, timing belt, drive belt, brake pads and fluid,
  coolant, transmission and differential oil, power steering fluid, tire rotation, alignment and
  replacement, suspension check, battery check and replacement, air conditioning, wipers and the
  yearly inspection. Electric cars skip the engine items, diesel cars skip spark plugs. The
  intervals are general guidance: check your car's owner's manual, and turn off what your car
  doesn't have (for example a timing chain instead of a belt). Every item has an interval in km,
  in months, or both, and "due soon" fires a set distance or number of days early. The item is
  **due** at whichever comes first. Edit, disable or add items in the car's maintenance schedule.
  For a due point in km, Carify also shows **About** and a date: when you'll probably reach it at
  the rate you've been driving (from your km readings over the last three months, or all of them;
  it needs readings at least two weeks apart). The "due soon" notification can come from that
  date too, so a km-only item is announced even while the app is closed. "Overdue" still comes
  only from the odometer or the calendar.
  **Add recommended items** adds the presets a car doesn't have yet, for cars made before new
  presets arrived. Update the app on all your devices before you log the new service types.
- **Reminders at a set time:** for checks that follow the calendar and not the odometer, such as
  tire pressure every Sunday at 10:00. In **Add item** (or in an existing item) set **Schedule**
  to **Reminder at a set time**, then choose **Every** 1, 2, 3... **days**, **weeks** or
  **months**, the **Time**, and the day it starts. For weeks, pick one or more **Days**. For
  months, the reminder falls on the start day's day of the month (the last day in shorter
  months). At each of its times the item becomes **Due** and a notification is sent. It stays due
  until you tap **Done**, on the car's home or inside the item, and the item shows when it was
  last done. Done syncs, so confirming on the phone clears it on the PC. These items are not
  part of **Log service**. Limits: Android prepares the next 14 reminders each time the app
  opens, so open the app at least that often (every two weeks for a daily reminder); on Windows
  a reminder shows when the app starts or at its hourly check, so it can be up to an hour late.
  Update the app on all your devices before you add the first one: a device still on the older
  version shows the item with no schedule.
- **A car bought used:** set **Bought as** to **Used** in the car's purchase info (with the
  purchase date and the odometer at purchase). Carify can't know what the previous owner did, so
  every schedule item shows **Unknown** instead of a due point, and sends no notification, until
  a service is logged for it. Right after you add the car, the **Service at purchase** form opens
  with the purchase date and odometer filled in: tick what the purchase service covered
  (**Select all** ticks everything), or go back to skip. The same form is behind the **Service at
  purchase** button on the maintenance screen while any item is still unknown. If you know of an
  older service (say the seller changed the timing belt at 80,000 km), use **Log service** with
  that date and odometer and the item counts from there. Without purchase info, or when bought
  new, items count from the purchase or from the day they were added, as before.
- **Logging:** **Log service** (pick which schedule items it covers, and the next due point
  restarts from that day and odometer), **Log fuel**, **Log charging**, **Log expense**
  (insurance, tax, parking, tolls and so on) or **Update km**. A car's home only offers what its
  fuel type uses: no charging for gasoline, diesel or plain hybrid cars, no fuel for electric
  ones. The current odometer is simply the highest reading you entered. A lower number than the
  current one still saves, after a warning.
- **History:** every entry of a car, newest first, with the shop, station or vendor, the
  description and the amount of fuel or energy under each one. The buttons on top (**All**,
  **Services**, **Fuel**, ...) show one kind of entry at a time. The pencil icon on a row opens the entry to
  edit it: change any field and **Save**. For a service you can also change which schedule items
  it covers, and their next due points move with it. The bin icon asks to confirm right under
  that row, then deletes the entry. Edits sync like new entries; if two devices edit the same
  field of one entry, the later edit wins.
- **Export:** on the History screen, **Export CSV** saves every entry of the car to a `.csv`
  file that Excel or Google Sheets opens (amounts as plain numbers, distances in your unit).
  **Service history sheet** saves a `.html` page with the car's services, their cost and the
  total: open it in any browser to print it or save it as PDF, for example when you sell the
  car. These files are for reading; to move data between devices use the backup or sync.
- **Reports:** per car, for one year or **All time**: totals by month (by year for all time),
  category and service, cost per km, and average fuel efficiency. For one car and one year you
  also see the fuel price (per litre or gallon) and the fuel efficiency month by month. With two
  or more cars, **Reports for all cars** on the garage adds them up, with a total per car
  (archived cars are left out; fuel efficiency is per car only). The distance for cost per km
  counts from your last reading before the period, so the drive into January counts too.
- **Settings:** language (English / العربية), currency, units (distance, volume, tire pressure,
  temperature, fuel efficiency), the default warning distance (in km) and days for new items,
  this device's notification settings (see Notifications), backup, and Google Drive sync. Carify follows your device's light or dark theme.
- **Notifications:** Android shows a notification when an item becomes due soon or overdue, even
  when the app is closed (the first time, it asks you to allow notifications). On Windows, Carify
  checks when it starts and then every hour while it's running. Each device keeps its own record
  of what it has already told you, so a second device may notify you again once.
  In Settings → **Notifications on this device** you choose the time scheduled notifications
  come (**Notify at**, 09:00 at first), how many days before an insurance or registration expiry
  to warn (30 at first), and after how many days without a km reading Carify reminds you to enter
  one (30 at first; 0 turns it off). That reminder only comes for a car with items due by km.
  These three stay on the device they were set on: the phone and the PC can differ.

## Set the currency first

Amounts are stored as numbers without a currency. If two devices used different currencies, the
totals would silently mix them. So **Carify blocks changing the currency while you're signed in
to sync.**

**Set the currency (Settings → Currency, a three-letter code such as USD, EUR, SAR, JOD) before
you add a second device.** Once you are signed in, the currency is the same on all of them. To
change it later, sign out of sync first, change it, then sign in again.

## Moving from v1

Carify v2 is a new app. It can't open v1's database directly, but v1's backup file works.

1. In **v1**: Settings → **Export backup**. Save the `.json` file somewhere you can reach from
   the new install (Drive, email to yourself, a USB cable). Check the file exists.
2. **Uninstall v1.** (v1 and v2 share the app identity `com.carify.app` on Android but are signed
   with different keys, so Android refuses to install v2 over v1. Don't uninstall before step 1
   is done: it deletes v1's data.)
3. **Install v2** ([Windows](install-desktop.md), [Android](install-android.md)).
4. In **v2**, make sure you are **signed out of sync**, then Settings → **Import backup** and
   choose the file. It reports how many rows were new and how many were updated. Nothing is
   removed. If the file isn't a valid backup, nothing is changed.
5. Check your cars and records, then set the currency (above) and only then sign in to sync.

Importing is only allowed while signed out, because an import while syncing could push a
half-restored state to your other devices. Do the import on **one** device and let sync carry it
to the others.

**If your data is already in Google Drive** (another device synced it), sign in first and let it
sync, and import a backup only after that. On a device's first sync, data already on the device
wins over the cloud copy field by field, so an older backup imported first would overwrite newer
edits from your other devices. To import later: sign out, import, then sign in again.

## Sign in and sync

Settings → Google Drive sync → **Sign in with Google**. Your browser opens; sign in, then come
back to Carify (on the phone, it returns by itself). Carify can see only its own hidden folder in
your Drive, never your other files.

Changes then sync a few seconds after you make them and every 30 seconds or so while the app is
open (**Sync now** does it at once). To add another device, install Carify there and sign in with
the **same Google account**. Everything is stored per record, so edits made on two devices at the
same time merge field by field; if both changed the same field, the later change wins.

What stays on each device: the language, the notification time and days, the record of what was already notified, and the sync
bookkeeping. The currency, units and the default warning distance and days are shared.

If you see "You were signed out", Google ended the sign-in (a project in *Testing* mode does this
every 7 days, see [google-drive-setup.md](google-drive-setup.md)). Sign in again; nothing is lost.

## Encryption (optional)

Settings → Google Drive sync → **End-to-end encryption**: choose a passphrase (at least 8
characters). From then on Google Drive holds only scrambled data; the key stays in Windows
Credential Manager / the Android Keystore on your devices.

- On every other device you'll see "locked" until you type the same passphrase once. A locked
  device **does not upload anything**, so it can't leak plain text, and it can't sync until unlocked.
- **A forgotten passphrase can't be recovered.** Devices already unlocked keep working, and your
  data stays on every device (export a backup to be safe).
- What Google can still see: when something changed, which kind of record it is, and sizes.

## Backup

Settings → **Export backup** saves everything to one `.json` file; **Import backup** reads one
back (it adds and updates, never deletes, and only while signed out). Export a backup now and
then: it's the safety net if a phone is lost before it ever synced.

If your data is already in Google Drive, sign in and let it sync before you import anything (see
[Moving from v1](#moving-from-v1) for why). To import on a device that syncs: sign out, import, then
sign in again.

## Before first use (owner's to-do list)

Things only you can do, because they need your Google account, your phone or your signature:

1. **Create the Google Cloud project and the `.env` file:**
   [google-drive-setup.md](google-drive-setup.md), then fill in
   `apps/client/src-tauri/.env` from `.env.example`.
2. **Create the Android upload key** and register its SHA-1 with the Android OAuth client:
   [install-android.md](install-android.md), Parts B and E.
3. **Build and install** the signed APK and the Windows installer.
4. **Run the device checks** on the phone ([install-android.md](install-android.md), "Device checks").
5. **Do the real sign-in and encryption check on both platforms:** sign in on both with one
   account, add a record on each and see it on the other, turn on encryption, unlock the other
   device, and confirm a record still arrives.
