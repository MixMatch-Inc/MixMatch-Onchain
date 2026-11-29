-- Account deletion must remove the member's posts. (Found by tests: the original FK blocked deleting any user who had posted.)
ALTER TABLE circles.drops DROP CONSTRAINT drops_by_fkey,
  ADD CONSTRAINT drops_by_fkey FOREIGN KEY (by) REFERENCES identity.users(handle) ON DELETE CASCADE;
