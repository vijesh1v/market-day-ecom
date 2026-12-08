# Market Day | Local grocery pickup demo

A separate one-shop prototype for grocery pickup. It is not part of Malabar Coirs. Products, quantities and prices are sample data.

## Run it in Windows / Antigravity

1. Extract the ZIP. Open the extracted **market-day-demo** folder in Antigravity (the folder containing package.json).
2. Open a terminal in that folder. Run **npm.cmd start** in PowerShell. Node.js 20+ is required. There's nothing to install. On other shells, **npm start** also works.
3. Open **http://127.0.0.1:3100**. Keep the terminal open. Stop the server with Ctrl+C.

If port 3100 is used, run **$env:PORT=3101; npm.cmd start** in PowerShell and use port 3101 in the browser.

## Try the stock-change flow

1. In **Shop**, add one Whole wheat bread and one Whole milk. Use **Demo Buyer** as the name and select **Request pickup**.
2. Open **Shop desk**. In Available stock, set Whole wheat bread to 0 and select its Save button. The request now pre-fills 0 bread and 1 milk. Select **Confirm quantities and total**.
3. Open **My orders** in the same browser. The revised total is ₹30. Choose **Accept changes** or **Decline**. Declining releases the stock held for the revised request.
4. If you accepted, return to **Shop desk** and select **Mark collected and paid** to simulate the in-person handover. **My orders** now shows Collected.

If every requested quantity is filled, the order goes directly to Ready for pickup. If every item is unavailable, the order is marked Unavailable.

## Try product management in the Shop Desk

1. Open **Shop desk → Manage products**, select **Pantry**, and add **White sugar** with pack size **1 kg**, price **₹52.50**, and initial stock **7**.
2. Open **Shop**, find White sugar and send a pickup request for one pack as **Demo Buyer**.
3. Return to **Manage products** and edit the price to **₹60.25**. The storefront uses the new price; **My orders** still shows **₹52.50** for the original request. If the shop confirms it, the original price also applies at pickup.
4. Select **Hide** next to the product. It disappears from **Shop** but remains in the Shop Desk and existing requests. Use **Show** to list it again. For a temporary sellout, set available stock to **0** instead.

## Files and tests

- **server.js**: local Node server with order and stock rules.
- **public/app.js**: customer and shop views, written in plain JavaScript.
- **package.json**: sets type to module, so .js uses import/export.
- **npm.cmd test** on PowerShell (or **npm test**) runs automated tests for pickup orders and product management.
- **data/demo.json**: generated on the first change, stores local stock and sample orders. To reset, stop the server, rename that file as a backup, and restart. The browser stores only its demo order references and cart; clear site data if you also want an empty browser basket.

## Demo limits

For local testing only: no shop or buyer authentication, no real payments, no messages, no delivery, and no public hosting. Both views intentionally share the same local demo server. Do not enter payment information or real customer details or expose this server to the internet. A real pilot needs separate authenticated roles, private order access and order notifications.
