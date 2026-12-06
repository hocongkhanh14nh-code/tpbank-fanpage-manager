-- Assign staff by authenticated membership, not fabricated accounts. Keep the existing live lead records unchanged.
alter table fanpage_care_v1.rbo_roster add column member_user_id uuid unique references fanpage.members(user_id) on delete set null;
alter table fanpage_care_v1.lead_reviews add column handoff_verified_by uuid,add column handoff_verified_at timestamptz,add column accepted_at timestamptz;
alter table fanpage_care_v1.lead_reviews add constraint lead_handoff_evidence_pair check((handoff_verified_by is null)=(handoff_verified_at is null));
