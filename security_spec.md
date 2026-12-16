# Security Specification & Dirty Dozen Threat Model

## 1. Data Invariants
1. **Identity Integrity**: A non-admin user can only create their own `/users/{uid}` profile with `role: 'teacher'` and can never escalate `role` to `'admin'` or `'reviewer'`.
2. **Rubric Referential Integrity**: Every `/rubricItems/{itemId}` must reference an existing `/rubricCategories/{categoryId}` verified via `exists()`.
3. **Evaluation Ownership & Privacy**: Only the owning teacher (`ownerUid == request.auth.uid`), an `admin`, or a `reviewer` can read (`get` or `list`) an evaluation document. Other teachers cannot read or list peer evaluations.
4. **Submission Locking**: Once an evaluation reaches `'submitted'` or `'reviewed'`, the teacher cannot mutate scores, evidence, or signatures unless a reviewer/admin returns it to `'revision_requested'` or an admin updates it.
5. **Reviewer Field Isolation**: Teachers can never set or modify `reviewerRank`, `reviewerComment`, `reviewedBy`, `ownerUid`, `isDemo`, or `createdAt`.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`, and `createdAt` is immutable after creation.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation on Create**: Creating `/users/{myUid}` with `{ role: 'admin' }` by a non-bootstrap user.
2. **Role Escalation on Update**: Updating `/users/{myUid}` with `{ role: 'reviewer' }` as a teacher.
3. **Cross-User Evaluation Read (`get`)**: Teacher A calling `getDoc(/evaluations/teacherB_eval)`.
4. **Blanket Evaluation List (`list`)**: Teacher A calling `getDocs(collection(db, 'evaluations'))` without `where('ownerUid', '==', teacherA_uid)`.
5. **Shadow Ghost Field Injection**: Creating/updating an evaluation with an extra undeclared field `{ isVerified: true }`.
6. **Score Tampering After Submission**: Teacher updating `responses` or `totalScore` while `status == 'submitted'`.
7. **Self-Ranking Attack**: Teacher updating `reviewerRank: 1` or `status: 'reviewed'` on their own draft.
8. **Orphaned Rubric Item**: Admin creating `/rubricItems/{id}` pointing to a non-existent `categoryId`.
9. **Path ID Poisoning**: Creating `/evaluations/<1000-char invalid ID with spaces>` bypassing `isValidId()`.
10. **Client Timestamp Spoofing**: Creating an evaluation with a backdated `createdAt` not matching `request.time`.
11. **Unverified Email Spoofing**: Request with `email == 'gskimm2naver@gmail.com'` when `email_verified == false`.
12. **Teacher Rubric Modification**: Teacher attempting to create/update/delete `/rubricCategories/{id}` or `/rubricItems/{id}`.

## 3. Verification Test Plan (`firestore.rules.test.ts` Reference)
Run against Firebase Emulator Suite (`@firebase/rules-unit-testing`) when testing offline rules:
- Assert `assertFails(...)` for all 12 Dirty Dozen payloads above.
- Assert `assertSucceeds(...)` for bootstrap admin creating rubric categories/items, teacher creating/updating their own draft, teacher submitting evaluation, reviewer transitioning `'submitted'` -> `'reviewed'` with `reviewerRank` & `reviewerComment`, and owner deleting their own evaluation.
