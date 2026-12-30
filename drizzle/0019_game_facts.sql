CREATE TABLE "game_facts" (
	"user_id" uuid NOT NULL,
	"fact" text NOT NULL,
	"sense" text NOT NULL,
	"state" text NOT NULL,
	"strength" smallint NOT NULL,
	"answered_at" timestamp with time zone NOT NULL,
	CONSTRAINT "game_facts_user_id_fact_sense_pk" PRIMARY KEY("user_id","fact","sense")
);
--> statement-breakpoint
ALTER TABLE "game_facts" ADD CONSTRAINT "game_facts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;