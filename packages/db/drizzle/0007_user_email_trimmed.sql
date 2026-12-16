ALTER TABLE "user" DROP CONSTRAINT "user_email_lowercase";--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_email_lowercase" CHECK ("user"."email" = lower(btrim("user"."email")));