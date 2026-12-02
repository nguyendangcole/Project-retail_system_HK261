import { redirect } from 'next/navigation';
import LiquidForm from '@/components/LiquidForm';
import { sessionCustomerId } from '@/lib/auth';
import { safePath } from '@/lib/handlers/account';
import { currentSearch, formState } from '@/lib/request';
import { pageMetadata } from '@/lib/seo';

/**
 * templates/customers[login].liquid — sign in + recover password, one page
 * (HANDOVER 3.9d). The recover handler redirects back to #recover, which the
 * inline script below turns into the recover view.
 */
export async function generateMetadata() {
  return pageMetadata('Sign in');
}

const SCRIPT = `
  (function () {
    'use strict';
    var loginView = document.querySelector('[data-login-view]');
    var recoverView = document.querySelector('[data-recover-view]');
    if (!loginView || !recoverView) return;
    function toggle(showRecover) {
      loginView.hidden = showRecover;
      recoverView.hidden = !showRecover;
    }
    document.querySelectorAll('[data-show-recover]').forEach(function (btn) {
      btn.addEventListener('click', function () { toggle(true); });
    });
    document.querySelectorAll('[data-show-login]').forEach(function (btn) {
      btn.addEventListener('click', function () { toggle(false); });
    });
    if (window.location.hash === '#recover') toggle(true);
  })();
`;

export default async function LoginPage() {
  // ?checkout_url=<path>: where to go once signed in (the assistant's "Sign in" sends the page it was on).
  const next = safePath((await currentSearch()).get('checkout_url'));
  if (await sessionCustomerId()) redirect(next ?? '/account');
  const [login, recover] = await Promise.all([formState('customer_login'), formState('recover_customer_password')]);

  return (
    <>
      <section className="page-container section-pad account-narrow">
        <div data-login-view="">
          <h1 className="section-title">Sign in</h1>
          {/* A wrong password comes back here with the same ?checkout_url. */}
          <LiquidForm type="customer_login" id="customer_login" returnTo={next ? `/account/login?checkout_url=${encodeURIComponent(next)}` : undefined}>
            {next ? <input type="hidden" name="checkout_url" value={next} /> : null}
            {login.errors.length ? <div className="form-errors">Incorrect email or password. Please try again.</div> : null}
            <div className="field">
              <label htmlFor="LoginEmail">Email</label>
              <input className="input" type="email" name="customer[email]" id="LoginEmail" autoComplete="email" required />
            </div>
            <div className="field">
              <label htmlFor="LoginPassword">Password</label>
              <input className="input" type="password" name="customer[password]" id="LoginPassword" autoComplete="current-password" required />
            </div>
            <button type="submit" className="btn btn--primary btn--full">Sign in</button>
            <div className="account-links">
              <button type="button" className="account-link" data-show-recover="">Forgot your password?</button>
              <a className="account-link" href="/account/register">Create account</a>
            </div>
          </LiquidForm>
        </div>

        <div data-recover-view="" hidden>
          <h1 className="section-title">Reset your password</h1>
          <p className="account-note">We’ll email you a link to reset your password.</p>
          <LiquidForm type="recover_customer_password" id="recover_customer_password">
            {recover.posted_successfully ? <div className="form-success">Check your email for a link to reset your password.</div> : null}
            {recover.errors.length ? <div className="form-errors">Please enter a valid email address.</div> : null}
            <div className="field">
              <label htmlFor="RecoverEmail">Email</label>
              <input className="input" type="email" name="email" id="RecoverEmail" autoComplete="email" required />
            </div>
            <button type="submit" className="btn btn--primary btn--full">Send reset link</button>
            <div className="account-links">
              <button type="button" className="account-link" data-show-login="">Back to sign in</button>
            </div>
          </LiquidForm>
        </div>
      </section>

      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
