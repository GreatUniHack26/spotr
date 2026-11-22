# Retention, withdrawal and erasure

Owner issue: [#4 MVP-005](https://github.com/AvalancheTech/spotr/issues/4). Status: draft for review.
Implemented by [#65](https://github.com/AvalancheTech/spotr/issues/65) (workers),
[#66](https://github.com/AvalancheTech/spotr/issues/66) (account erasure) and
[#75](https://github.com/AvalancheTech/spotr/issues/75) (backups), and verified by
[#73](https://github.com/AvalancheTech/spotr/issues/73). The database mechanics are in
[data model § voice consent](../data-model.md#voice-consent-retention-and-stt-improvement).

## Retention schedule

"Ceiling" means the maximum. Shorter periods are allowed. A row marked **DB** is enforced
by a database constraint. Changing it needs a migration and a new notice version.

| Data | Ceiling | Trigger and mechanism |
| --- | --- | --- |
| Workout/routine events, custom catalogue, preferences | Until the user deletes the stream or account | Stream deletion or account erasure. Archive is reversible and **is not** deletion |
| Live recognition audio | Not persisted | Freed after recognition, pause, end, sign-out or interruption |
| Voice-improvement metrics | **12 months** after collection | Expire per-user measurements and delete them on withdrawal |
| Speech samples (clips and transcripts) | No retention in the MVP | No sample upload or storage |
| Locally queued contribution (not yet uploaded) | 7 days, or immediately on withdrawal or sign-out | Device discards it. The server rejects uploads under withdrawn or expired consent |
| Training exports | No later than the earliest audio expiry of their samples (DB). Not produced in the MVP | Invalidated on withdrawal or deletion; a purge worker removes objects |
| Audio deletion jobs | 30 days after `completed_at` | Purge worker. Rows hold an object key only, no user ID |
| Consent records (voice, chat) | Life of account | Deleted at account erasure |
| AI chat context | Not stored by Spotr after the response | Provider retention recorded in [#68](https://github.com/AvalancheTech/spotr/issues/68); target zero, maximum 30 days for abuse monitoring |
| Server/app logs, crash reports | 30 days | Log sink retention setting |
| Other pseudonymous product metrics | 12 months after the [#81](https://github.com/AvalancheTech/spotr/issues/81) decision | Scheduled deletion |
| Pilot records and survey answers | 12 months after the #81 decision | Manual deletion, recorded in #81 |
| Server backups | 35 days rolling | Backup lifecycle policy plus erasure replay (below) |
| Device local database | Until sign-out, device revocation, account erasure or uninstall | App purge on sign-out and revocation |

The dormant speech-sample schema caps audio at **90 days after capture (DB)** and
metadata at **12 months after capture (DB)**. Those ceilings apply if speech samples are
enabled in a future release after a new review and notice. The MVP metrics policy uses
the same 12-month maximum through the metrics retention job.

## Withdrawal behaviour

| Choice withdrawn | Immediate effect | What can't be undone (state it in the notice) |
| --- | --- | --- |
| Voice-improvement metrics | Block future uploads and delete linked measurements on withdrawal. The device discards queued metrics. Logging keeps working | Evaluation results already combined across testers |
| AI chat | Future requests blocked; consent record kept with `withdrawn_at` | Responses already shown; any provider retention under its terms |
| Share revocation | Recipient loses server access straight away | Anything the recipient already viewed, copied or screenshotted |
| Microphone permission (OS) | Listening stops with an honest "stopped" state; manual logging continues | — |

## Account erasure procedure

Run as a trusted service operation with idempotent steps. Retry until every step completes,
and record the completion time. Target: live systems within **30 days** of the request.
In-app account deletion is required (Apple guideline 5.1.1(v)).

1. Confirm identity in-app (signed-in session) and show what will be deleted and what can't be.
2. Revoke all device sessions and refresh tokens. Devices purge their local database on next
   contact, and sign-out purges immediately.
3. Delete the user row inside a transaction. FK cascades remove streams, events, shares,
   consents and linked voice-improvement metrics. For any speech-sample records, the database
   triggers enqueue audio deletion and invalidate exports.
4. Delete the identity at the auth provider and any provider-held data (chat, crash reports)
   through each processor's deletion path.
5. The object-deletion worker removes the queued audio objects and marks the jobs complete.
6. **Backups:** write the erased user ID to an erasure ledger kept outside the backups (IDs only).
   Every restore must replay the ledger before the service resumes. Backups age out within 35 days.
7. Send a confirmation to the privacy contact channel. Keep a minimal erasure log entry
   (random request ID, timestamps, no personal data).

**Offline limitation:** after account deletion, an offline device can keep its local copy until
Spotr reconnects on that device or the app is uninstalled.

## Data subject rights

| Right | MVP path | Response time |
| --- | --- | --- |
| Access / copy | Request to the privacy contact; the team exports the user's events and consent records as JSON. An in-app export is a later improvement | One month |
| Rectification | In-app corrections append events. Account details through the provider or the privacy contact | Immediate / one month |
| Erasure | In-app account deletion; per-stream deletion; voice-metrics withdrawal | Live systems ≤30 days; backups ≤35 days |
| Withdraw consent | Settings toggles for voice-improvement metrics and AI chat, as easy as granting | Immediate |
| Object (legitimate interests: metrics, logs) | In-app metrics opt-out; other objections to the privacy contact | One month |
| Portability | Same as access, as machine-readable JSON | One month |
| Complain | ICO details in the notice | — |

## Verification (owned by #73)

- [ ] Withdrawal deletes linked metrics and rejects uploads from a stale offline client.
- [ ] A foreign-account consent ID, any speech sample, and any metric with unapproved fields are rejected.
- [ ] Keep `test_withdrawal_erases_samples_and_queues_audio` for the dormant speech-sample schema.
- [ ] Expiry workers delete at the ceiling; jobs retry after failure.
- [ ] Account erasure removes server rows, provider identity and objects; the device purges on next contact.
- [ ] A backup restore replays the erasure ledger.
- [ ] Revoked share: the recipient gets no rows; the voice tables are never readable.
