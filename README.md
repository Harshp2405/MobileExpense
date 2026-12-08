# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).


# 🎉 Your deployment is ready

Dashboard       https://expo.dev/projects/880b205f-de76-42f0-9dbe-4ff35823ad1c/hosting/deployments
Deployment URL  https://harsh-1224-expensetracker--rvxaemtcwm.expo.app
Alias URL       https://harsh-1224-expensetracker--expense-web-app.expo.app

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Edit a fuel fill-up

In the Fuel tab, swipe a fill-up right and tap **Edit**, or tap its pencil icon.
Update the readings,
litres, price, date or note; leave the end reading blank for a pending fill-up.
The cost and reporting month are recalculated when saved, and the change is
queued for sync. Swipe left to delete, or tap a pending fill-up to add its end
reading as before.

## Edit an account

Tap the pencil icon on an account to edit its name, type, color and initial
balance. Initial balance is the opening amount, not the current computed balance;
income, spending and transfers are still applied separately. Saving preserves
account and transaction identities, marks changes pending, and notifies automatic
sync. Name changes also re-send linked expenses, income and transfers because the
server links them by name. Duplicate account names are rejected.

## Import and export the local database

Open **Settings > Import / Export Database**.

- **Export Database** saves a version 2 portable JSON backup of all eight data
  tables: expenses, categories, subcategories, budgets, fuel logs, income,
  accounts and transfers. Android uses the configured export folder, iOS offers
  file sharing, and web requests a browser download.
- **Export Excel Backup** saves the same all-month database data as an `.xlsx`
  workbook. **Import Excel** accepts that workbook, monthly report workbooks,
  the Excel sample template, and expense CSV files. The Expenses tab also offers
  Excel import. Backups have a `Database Format` sheet and one sheet for each
  database table; keep the sheets, column headers, IDs and relationships intact.
- Excel backups use the same validation, merge, row/file limits and rollback
  protections as portable JSON backups. Imported data is merged, never replaced;
  counts of added and skipped records are displayed.
- Older monthly reports and CSV files may lack transaction identities, account
  links, creation times, or history. Matching uses the columns present and can
  skip distinct similar records; account balances may differ when history is
  missing. Report account balance/income/spending columns are informational,
  not imported transactions. An account referenced by name must be included in
  the Accounts sheet. Unknown populated sheets/columns, formulas and invalid
  rows are rejected rather than silently ignored.
- **Import Database** lets you select that JSON file, review table counts and
  confirm a merge. Export a safety copy first and close other browser tabs using
  the app before importing.
- Existing accounts/categories match by case-insensitive name, subcategories by
  parent and name, and budgets by month. Existing values win these conflicts.
  Transaction matches use remote IDs or matching content (including creation
  time and remapped account references). Identical transactions retain their
  multiplicity; repeating the same import does not add them again. A modified
  transaction without a remote ID can be treated as a different transaction.
- Imported IDs are remapped; account, category and transfer relationships remain
  linked. Newly inserted sync-enabled rows are marked pending for the existing
  sync process. Remote IDs are retained: only import trusted backups from your
  own account/backend.
- Native imports use one SQLite transaction. Web imports use synchronous storage
  writes with rollback and a recovery journal checked before app initialization.
  Quota/storage errors are shown, not reported as success.
- Receipt image **paths** are preserved but image files are not included. Local
  images from another device may be unavailable. Settings, authentication tokens
  and credentials are deliberately not included.
- Backups are unencrypted financial data. Keep them private. This importer
  accepts the new portable format, not a raw `.db` file or older Google Drive
  version 1 backup. Existing Drive backup/restore behavior is unchanged.
- The file limit is 20 MiB and 100,000 rows. Missing tables, invalid field types,
  duplicate IDs and broken references in the selected file are rejected before writes.
- Export leaves out local transfers linked to deleted accounts and subcategories
  of deleted categories, and exports transactions linked to deleted accounts as
  unassigned. The export message lists what was skipped. These rows stay unchanged
  in the app. Deleting an account now also deletes its transfers.
- Reopen the other tabs after importing so they reload the merged data.

Run the merge and SQLite/storage rollback tests with Node.js 22.13+:

```powershell
node --test src\lib\backup\portableData.test.mjs
```

## Email a local monthly report

In the Expenses tab, select a month and year, tap **Email Report**, and enter
one recipient address. The app reads that month's local expenses, fuel logs and
income plus current account balances, generates the PDF report, and opens an
email draft with the PDF attached.
Review the draft and tap **Send** in your email app.

- Requires `expo-mail-composer` and a configured email app on Android or iOS.
  Rebuild an existing native development/production app after installing it.
- No MongoDB, Resend account, API key, or backend is needed for this action.
- Generating a draft does not require server sync. Your email provider needs
  connectivity to deliver it; the email app may queue outgoing mail offline.
- The PDF (also used by **Export PDF**) has Expenses, Fuel, Income and Accounts
  sections. Account balances are all-time (opening + income − expenses ±
  transfers); fuel logs are not linked to accounts. **Export Excel** creates
  **Expenses**, **Fuel**, **Income**, and **Accounts** sheets for the selected
  month. Fuel-only reports can also be exported.
  Income is limited to the selected month; accounts include type, opening balance,
  all-time income, spending and current balance. Income-only and accounts-only
  reports can be exported too. Native email drafts and Resend attachments use the
  same full PDF as **Export PDF**, not just summary totals.
- The report contains unmasked financial details;
  verify the recipient and attachment before sending.
- The app does not claim delivery, because opening/closing a composer cannot
  reliably confirm it. Canceling the draft sends nothing through this app.
- On web, the same button downloads a PDF using `jspdf`, then attempts to open an
  email draft with the recipient and summary. Attach the downloaded
  PDF manually. A configured browser/OS email handler is required to open the
  draft; otherwise compose in your webmail. No email is sent automatically.
- The browser PDF uses built-in fonts, which may not render all non-Latin
  transaction text. Native PDF generation remains unchanged.

Run the report and Excel regression tests with the existing dependencies and Node.js 22.13+:

```powershell
node --experimental-vm-modules --test src\lib\reports\monthlyReportData.test.mjs
```

These exercise the email button handlers, native PDF content, browser PDF and
Excel output. Device printing, mail apps, file storage and network delivery are
mocked; no real email is sent by the tests.

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.


to install or create .apk 

npm install  eas-cli
eas login
// Enter email and pass
eas build:configure
eas init --id {if have id then else create by expo}


- "main": "expo-router/entry",