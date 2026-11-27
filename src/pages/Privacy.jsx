import { Link } from 'react-router'
import PageHeader from '../components/PageHeader'
import PageShell from '../components/PageShell'
import '../styles/Privacy.css'

export default function Privacy({ signedIn = false }) {
  return (
    <PageShell width="narrow" className="privacy-page">
      <PageHeader title="Your privacy" subtitle="A plain-language look at what happens to your information." />
      <div className="privacy-sections">
        <section aria-labelledby="privacy-stored">
          <h2 id="privacy-stored">What is saved</h2>
          <p>Closure uses Supabase to manage your account and save your preferred name, email, goals, timezone and settings. Your saved moods and notes, journal entries, unsent letters, story, reflections and reasons for no contact are stored there too.</p>
          <p>Opening Closure while signed in records an app-visit date. No-contact dates are saved only when you confirm them. The tracker does not read your messages or monitor whether you contact anyone.</p>
          <p>If you enable reminders, we also save a browser push subscription, a device identifier and your chosen reminder time so a reminder can reach that device. Your browser keeps a sign-in session so you can stay signed in. While you write, unsaved drafts are kept in a separate device-only database. They are never synced or put in the public offline cache. Closure does not encrypt these local drafts; anyone who can access your browser profile may be able to read them. Drafts are removed after saving, explicit discard, sign-out or account deletion on this device. Browser storage limits, a full disk or device-data cleanup can remove drafts.</p>
        </section>
        <section aria-labelledby="privacy-device">
          <h2 id="privacy-device">What stays on this device</h2>
          <p>Closure uses browser storage to remember your sign-in session and colour theme. If you enable reminders, the browser also keeps a random device identifier so Settings can manage reminders on this device.</p>
          <p>The offline app cache contains public app files, fonts and images. It does not contain your saved account data or writing. Unsaved writing drafts use the separate device-only storage described above.</p>
          <p>The app does not include advertising trackers, page-view analytics or embedded social feeds. Hosting, sign-in and notification providers may process technical requests needed to run their services; this page does not promise that those providers keep no logs.</p>
          <p>The For today slides do not record which slides you view. An optional answer about why you were away stays on that screen and is not saved or sent. No-contact dates you choose to confirm are saved to your account.</p>
        </section>
        <section aria-labelledby="privacy-access">
          <h2 id="privacy-access">Who can access your writing</h2>
          <p>The app is designed to let each signed-in person access their own saved data. Other people using Closure cannot browse your writing through the app.</p>
          <p>Your writing is not end-to-end encrypted. That means it is not locked with a key that only you hold. People with the appropriate backend administrator permissions can access saved data, including writing. Closure does not promise that only you can read it.</p>
        </section>
        <section aria-labelledby="privacy-community">
          <h2 id="privacy-community">If you choose Community</h2>
          <p>Community is optional. It shares only the fresh messages you type there, never your journals, letters, moods, story or saved reflections. We save your messages, guideline and adult confirmation, reports and hide choices. Custom messages are reviewed by people before sharing; exact, approved preset phrases can appear immediately.</p>
          <p>Other members and app moderators are not shown who wrote a message. They cannot open a writer’s profile or contact them through Community. Your own words could still identify you or someone else, so leave out names and contact details. The service operator can technically access ownership and message text in the database. This is not end-to-end encrypted or a guarantee that text cannot identify its writer.</p>
          <p>Members see only broad day labels. Moderators see message age, report counts and parent-message context to review safely, but no author identities. Community does not send notifications. Urgent messages stay unshared; the writer is offered Support. Community is not monitored emergency support, and no automatic emergency contact is made.</p>
          <p>Leave community in Settings deletes your membership and all the messages you wrote, including replies linked to deleted posts. It also removes your reports and hide choices. Minimal sending records enforce daily limits and are removed by the next scheduled cleanup after 48 hours. An active ban remains until expiry or account deletion. Permanent bans remain until account deletion. These limits depend on the operator running the scheduled cleanup.</p>
          <p>Rejected messages are removed 30 days after review, resolved reports after 90 days and moderation audit records, including reason codes, after 12 months by the scheduled cleanup. Approved, hidden, urgent and pending messages, and unresolved reports, have no automatic expiry; you can delete your posts or leave. Account deletion removes your Community data too. Provider-managed backups and logs are outside these live-data deletion promises.</p>
          <p>The current Download my data file covers personal app data and does not include Community messages. Copy any of your Community words you want to keep before deleting or leaving. Community messages are not saved in an offline cache or as device drafts.</p>
        </section>
        <section aria-labelledby="privacy-reminders">
          <h2 id="privacy-reminders">Notifications stay general</h2>
          <p>Closure reminder notifications use fixed, general text. They never include your name, moods, notes, writing, no-contact reasons or counts. Your browser or device may still show the Closure app name or icon on a lock screen.</p>
          <p>Reminders are optional and apply to the device where you enable them. You can turn them off in Settings or your browser. Signing out tries to remove that device’s reminder registration. If it cannot finish, you can block notifications in your browser. Delivery can be delayed.</p>
        </section>
        <section aria-labelledby="privacy-choice">
          <h2 id="privacy-choice">Take a copy or leave</h2>
          <p>In Settings, choose Download my data for a readable Markdown file or a JSON file. The file is prepared in your browser from your saved rows. Unsaved device drafts are not included; save them to your account first if you want them in the download. It includes writing and letters, so keep the downloaded copy somewhere private.</p>
          <p>Delete my account asks you to type DELETE and confirm that the action is permanent. It removes your live account and its saved app data, including reminder registrations. You can download a copy first.</p>
          <p>Account deletion does not remove files you downloaded, your Google account, browser history, or provider-managed backups and logs. This page does not promise a retention period for those provider copies. A reminder already on its way may still arrive.</p>
        </section>
        <section aria-labelledby="privacy-support">
          <h2 id="privacy-support">A little room to pause</h2>
          <p>The support exercise does not save what you do there. The urge-to-text flow does not record that you felt an urge or keep a timer history. Reasons and reflections you choose to save are saved to your account like your other writing.</p>
          <p>You decide what to write and whether to use reminders or celebrations. You can return in your own time.</p>
        </section>
      </div>
      <Link className="privacy-back" to={signedIn ? '/onboarding' : '/'}>{signedIn ? 'Back to Settings' : 'Back to Welcome'}</Link>
    </PageShell>
  )
}
