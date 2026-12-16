-- Additive only: tasks may require submitting a published form; responses may bind to a Task.id.
-- Qualify public.* so Neon pooler sessions without search_path still apply the patch.
ALTER TABLE public."Task" ADD COLUMN IF NOT EXISTS "requiredFormId" TEXT;
ALTER TABLE public."RecurrenceSeries" ADD COLUMN IF NOT EXISTS "requiredFormId" TEXT;
ALTER TABLE public."FormResponse" ADD COLUMN IF NOT EXISTS "taskId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "FormResponse_taskId_key" ON public."FormResponse"("taskId");
CREATE INDEX IF NOT EXISTS "Task_teamId_requiredFormId_idx" ON public."Task"("teamId", "requiredFormId");
