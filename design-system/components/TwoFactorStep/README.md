The second sign-in step. It always says **who** is signing in, offers every method the account has, and explains failures in words.

**Built from:** `.tf` card (`surf`, 22px radius, like the palette): `.tf-who` pill (avatar, username, "Not you?" back to sign-in), `.tf-ic` hero-gradient icon tile, title and one line, `.tf-m` method tabs with icons (**App**, **Passkey**, **Email**, **Recovery**; only the ones set up are shown), `.otp` boxes in two groups of three (active box has the 2px accent ring, `.otp.bad` rings each in `bad` on a wrong code), `.tf-cd` countdown ring for app codes, a Trust this browser Checkbox (with the browser and city), the white `.wfull` Verify, and `.fine` help.

**States in the preview:** typing (Verify disabled until 6 digits), wrong code (boxes in `bad`, the reason and tries left, Try again), and Email (where it went, masked, a Just now chip, the resend countdown and a passkey fallback). Passkey shows one big accent ring and "Use your passkey" with the browser prompt.

**Consumer provides:** the username, methods available, the code state, tries left, the masked email, resend cooldown and the device name.

- Auto-submits at six digits; paste fills all boxes; Backspace walks back.
- After the last try, the account is locked for 15 minutes and the card says until when.
- Recovery swaps the boxes for one `mono` field (`xxxx-xxxx-xx`) and says how many codes are left.
- Phone: the card fills the width; boxes get `inputmode="numeric"` and `autocomplete="one-time-code"`.
