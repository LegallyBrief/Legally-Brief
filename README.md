# Legally Brief

A weekly newsletter site. Readers can only read and download. Publishing needs your private GitHub access key.

## One-time setup (about 15 minutes, free)

1. Create an account at github.com. Turn on two-factor authentication.
2. Create a new **public** repository called `legally-brief`. Tick "Add a README file".
3. Unzip this folder on your computer. In the repository choose **Add file > Upload files**, then drag in
   everything *inside* the folder (the .html files and the `assets`, `posts` and `media` folders). Press **Commit changes**.
4. Go to **Settings > Pages**. Under "Build and deployment" choose **Deploy from a branch**,
   branch `main`, folder `/ (root)`, and **Save**.
5. After a few minutes your site is live at `https://YOUR-USERNAME.github.io/legally-brief/`

## Create your access key

1. On GitHub: your profile picture > **Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**.
2. Name it "Legally Brief" and pick an expiry date (set a reminder to renew it).
3. Repository access: **Only select repositories**, then choose `legally-brief`.
4. Permissions > Repository permissions > **Contents: Read and write**.
5. Generate, copy the key, and keep it in a password manager. Never share it or upload it to the repository.

## Publishing each week

1. Open `https://YOUR-USERNAME.github.io/legally-brief/admin.html` and bookmark it. Sign in with your key.
2. Add a title and date.
3. Choose your document. For a Word file, press **Use this Word file as the blog text**, or type or paste the text yourself.
4. Use **Add image** to place pictures where the cursor is.
5. Press **Publish**. The post appears on the site in a minute or two.

A sample post is included so you can see the layout. Delete it from the same page.

## Good to know

- Anyone can see the admin page, but it does nothing without your key.
- The repository is public, so anything you publish (and its past versions) is publicly visible, even after deletion.
- Unfinished text is not saved between visits. Write in Word first and import it.
- If a key is lost or leaked, delete it on GitHub and create a new one.
- Font sizes are set at the top of `assets/style.css`.
- Mammoth (BSD-2-Clause) reads Word files; DOMPurify (Apache-2.0 / MPL-2.0) cleans post content.
