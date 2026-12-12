# Market Day | Grocery pickup demo

One shop, local sample data. Products, quantities and prices are fictional.

## Update and start in Windows / Antigravity

In an existing Market Day checkout, stop the server with Ctrl+C. Keep a private copy of any demo data you want to preserve. Your existing staff logins still work when you switch branches in the same folder.

    git fetch origin
    git switch --track origin/phase4-catalog-images

If the local branch already exists, use:

    git switch phase4-catalog-images
    git pull --ff-only

Node.js 20+ is required. No dependencies to install. In a terminal at the project root, create one local account for each staff role:

    node create-staff.js admin demo-admin
    node create-staff.js employee demo-employee

Choose and confirm a different demo password of at least 12 characters for each. Typing is hidden. These commands are a one-time setup; do not reuse passwords or enter them in command arguments. If your terminal does not support hidden input, use an interactive Windows Terminal or PowerShell window.

    npm.cmd start

Open **http://127.0.0.1:3100**. macOS/Linux can use **npm start**. If port 3100 is occupied in PowerShell, run **$env:PORT=3101; npm.cmd start** instead and use port 3101.

## Sign in and verify

- **Admin:** Shop Desk → Admin sign-in. Add a category like Beverages in Manage categories. Add optional text or number fields, such as Brand or Caffeine (mg). In Manage products, select Beverages and fill the custom fields. Rename/edit as needed; deleting a field removes its current catalog values. Move all products out before deleting a category.
- **Employee:** Shop Desk → Employee sign-in. Handle pickup requests, adjust inventory, and record collection. Employees cannot manage products or categories.
- **Customer:** Customer sign-in → Create a customer account. Select products, request pickup, and see only your own orders. You may need to sign out to switch roles in the same browser; a separate browser profile works too.

To simulate a stock change, place an order for bread and milk as a customer. As an employee, set bread stock to zero, confirm quantities, and return as the customer to accept the revised total. The employee can then mark it collected and paid. Prices already recorded in orders are unchanged by edits in the catalog.

## Category picker and photos

In **Shop Desk → Manage categories**, use **Filter categories** and the **Category to edit** dropdown. Only the selected category opens. Its icon appears beside its name; use **Save icon** to change it. In the same panel you can upload, replace or remove a category image. The category image appears in the storefront when that category is selected.

For a product image, use **Manage products → Edit**, then **Product image**. Save new products before adding their photos. Choose a JPEG, PNG or WebP file up to 2 MB. The browser resizes it, encodes it as WebP and leaves the original file unchanged.

Photo files are saved locally in **data/demo.json.images/**. Keep that folder with **data/demo.json** when making a private backup. Do not commit photo data or account files to GitHub.

## Local storage and tests

Run **npm.cmd test** (or **npm test**) for the automated tests. Products and pickup requests are in **data/demo.json**. Hashed local credentials are in **data/demo.json.users.json**. Neither belongs in GitHub. Existing sample products and orders are retained; old orders made without an account appear only to staff. New customer orders have a verified account association within the demo. Sessions expire after eight hours or when the server restarts.

Only run on your own computer with sample data. No email verification, real payments, delivery, public hosting or messaging. No production deployment is implied; review access, persistence, recovery and hosting security before handling real customer records.

## Cancel a pickup in Shop Desk

Employees and admins can open **Cancel pickup**, choose a reason, and confirm.
A requested order has no stock held. Cancelling an order awaiting buyer approval
or ready for pickup puts only the confirmed quantities back into available stock.
A cancelled order cannot be cancelled, accepted, declined or collected again.
Collected orders remain final. The buyer sees **Cancelled** and nothing due.
Available stock refers to packs not reserved for open orders. Stock is not
released automatically just because a customer has not collected an order.
