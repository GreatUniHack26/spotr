"""Run: python -m unittest discover -s tests -v.
Set SPOTR_TEST_PGURL to an expendable local database to also exercise Postgres.
Install tests/requirements.txt to validate the JSON Schema contract as well.
"""
import copy
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import unittest
import uuid

ROOT = Path(__file__).resolve().parents[1]
U = '10000000-0000-4000-8000-000000000001'
S = '10000000-0000-4000-8000-000000000002'
E = '10000000-0000-4000-8000-000000000003'
D = '10000000-0000-4000-8000-000000000004'
V = '20000000-0000-4000-8000-000000000001'
T = '20000000-0000-4000-8000-000000000002'
F = '20000000-0000-4000-8000-000000000003'
C = '30000000-0000-4000-8000-000000000001'
A = '30000000-0000-4000-8000-000000000002'
X = '30000000-0000-4000-8000-000000000003'
FIXTURE = f"""
INSERT INTO users(id, display_name) VALUES ('{U}', 'Alice'), ('{V}', 'Bob');
INSERT INTO devices(id, owner_id, label) VALUES ('{D}', '{U}', 'Phone');
INSERT INTO streams(id, owner_id, kind) VALUES ('{S}', '{U}', 'workout'), ('{T}', '{V}', 'routine');
"""
PAYLOAD = json.dumps({'source':'manual','operations':[{'op':'workout.create','name':'Test','notes':'','started_at':'2026-11-17T10:00:00Z','timezone':'Europe/London','routine_snapshot':None}]})

def event(event_id=E, stream=S, owner=U, seq=1, lamport=1, kind='command', target=None, payload=PAYLOAD):
    target = 'NULL' if target is None else f"'{target}'"
    return f"""INSERT INTO events(id,owner_id,stream_id,device_id,device_sequence,lamport,event_type,target_event_id,occurred_at,payload)
        VALUES ('{event_id}','{owner}','{stream}','{D}',{seq},{lamport},'{kind}',{target},'2026-11-17T10:00:00Z','{payload}');"""

class CommonChecks:
    def test_100_offline_commands_and_duplicate_rejected(self):
        batch = ''.join(event(str(uuid.UUID(int=i+1000)), seq=i+1, lamport=i+1) for i in range(100))
        self.assert_query(batch, 'SELECT count(*) FROM events;', '100')
        self.assert_rejected(batch + event(str(uuid.UUID(int=1000))), 'UNIQUE')

    def test_device_sequence_cannot_be_reused(self):
        self.assert_rejected(event()+event(F), 'UNIQUE')

    def test_cross_owner_stream_rejected(self):
        self.assert_rejected(event(stream=T), 'FOREIGN KEY')

    def test_cross_owner_device_rejected(self):
        self.assert_rejected(event(stream=T,owner=V), 'FOREIGN KEY')

    def test_undo_and_restore(self):
        sql=event()+event(F,seq=2,lamport=2,kind='undo',target=E,payload='{}')
        sql+=event(A,seq=3,lamport=3,kind='restore',target=E,payload='{}')
        self.assert_query(sql,'SELECT count(*) FROM events;','3')

    def test_undo_cannot_target_undo(self):
        sql=event()+event(F,seq=2,lamport=2,kind='undo',target=E,payload='{}')
        self.assert_rejected(sql+event(A,seq=3,lamport=3,kind='undo',target=F,payload='{}'),'earlier command')

    def test_undo_cannot_target_other_stream(self):
        sql=f"INSERT INTO streams(id,owner_id,kind) VALUES ('{X}','{U}','routine');"+event()
        self.assert_rejected(sql+event(F,stream=X,seq=2,lamport=2,kind='undo',target=E,payload='{}'),'earlier command')

    def test_undo_requires_later_logical_clock(self):
        self.assert_rejected(event()+event(F,seq=2,kind='undo',target=E,payload='{}'),'earlier command')

    def test_events_cannot_be_changed_or_deleted(self):
        self.assert_rejected(event()+f"UPDATE events SET occurred_at = '2026-11-18T10:00:00Z' WHERE id='{E}';",'append-only')
        self.assert_rejected(event()+f"DELETE FROM events WHERE id='{E}';",'explicit erasure')

    def test_explicit_stream_erasure_cascades(self):
        sql=event()+event(F,seq=2,lamport=2,kind='undo',target=E,payload='{}')+f"DELETE FROM streams WHERE id='{S}';"
        self.assert_query(sql,'SELECT count(*) FROM events;','0')

    def test_account_erasure_cascades(self):
        self.assert_query(event()+f"DELETE FROM users WHERE id='{U}';",'SELECT count(*) FROM events;','0')

    def test_empty_command_rejected(self):
        self.assert_rejected(event(payload='{}'), None)

    def test_all_default_metrics_seeded(self):
        self.assert_query('', 'SELECT count(*) FROM measurement_definitions;', '15')

    def test_missing_or_null_command_source_rejected(self):
        for payload in ('{"operations":[{}]}', '{"source":null,"operations":[{}]}'):
            self.assert_rejected(event(payload=payload), None)

    def test_account_erasure_with_custom_measurements(self):
        sql=f"""
        INSERT INTO exercises(id,owner_id,name,category) VALUES ('{X}','{U}','Custom','cardio');
        INSERT INTO measurement_definitions(id,owner_id,code,label,dimension,canonical_unit,allowed_units)
        VALUES ('{A}','{U}','custom','Custom','custom','point','["point"]');
        INSERT INTO exercise_measurements(exercise_id,measurement_id,position) VALUES ('{X}','{A}',0);
        DELETE FROM users WHERE id='{U}';
        """
        self.assert_query(sql,'SELECT count(*) FROM exercise_measurements;','0')

    def test_negative_sequence_rejected(self):
        self.assert_rejected(event(seq=-1), 'CHECK')

    def test_undo_accepts_equivalent_empty_json(self):
        sql = event() + event(F, seq=2, lamport=2, kind='undo', target=E, payload='{ }')
        self.assert_query(sql, 'SELECT count(*) FROM events;', '2')

    def test_control_payload_must_be_empty(self):
        sql = event() + event(F, seq=2, lamport=2, kind='undo', target=E, payload='{"source":"manual"}')
        self.assert_rejected(sql, None)

    def test_owner_is_immutable(self):
        self.assert_rejected(f"UPDATE streams SET owner_id='{V}' WHERE id='{S}';", 'ownership is immutable')

    def test_alias_cannot_expose_private_exercise(self):
        sql=f"INSERT INTO exercises(id,owner_id,name,category) VALUES ('{X}','{U}','Custom','cardio');"
        self.assert_rejected(sql+f"INSERT INTO exercise_aliases(id,exercise_id,alias) VALUES ('{A}','{X}','private');",'another user exercise')

class SQLiteChecks(CommonChecks, unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.db.executescript((ROOT/'database/sqlite/001_initial.sql').read_text())
        self.db.executescript(FIXTURE)

    def tearDown(self): self.db.close()

    def test_clocks_must_be_stored_as_integers(self):
        self.assert_rejected(event(seq=1.5), 'CHECK')
        self.assert_rejected(event(lamport=1.5), 'CHECK')

    def assert_query(self, sql, query, expected):
        try:
            self.db.executescript('BEGIN;'+sql)
            self.assertEqual(str(self.db.execute(query).fetchone()[0]),expected)
        finally:
            self.db.rollback()

    def assert_rejected(self, sql, message):
        try:
            with self.assertRaises(sqlite3.DatabaseError) as caught:
                self.db.executescript('BEGIN;'+sql)
            if message: self.assertIn(message.lower(),str(caught.exception).lower())
        finally:
            self.db.rollback()

@unittest.skipUnless(os.environ.get('SPOTR_TEST_PGURL'), 'SPOTR_TEST_PGURL not configured')
class PostgresChecks(CommonChecks, unittest.TestCase):
    @classmethod
    def psql(cls, sql):
        return subprocess.run([cls.psql_bin, '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', os.environ['SPOTR_TEST_PGURL']],input=sql,text=True,capture_output=True)

    @classmethod
    def setUpClass(cls):
        cls.psql_bin=shutil.which('psql') or '/Library/PostgreSQL/17/bin/psql'
        cls.schema='spotr_test_'+uuid.uuid4().hex
        cls.role=cls.schema+'_reader'
        result=cls.psql(f'CREATE SCHEMA {cls.schema}; SET search_path TO {cls.schema};'+(ROOT/'database/postgres/001_initial.sql').read_text())
        if result.returncode: raise RuntimeError(result.stderr)
        result=cls.psql(f'CREATE ROLE {cls.role} NOLOGIN; GRANT USAGE ON SCHEMA {cls.schema} TO {cls.role}; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA {cls.schema} TO {cls.role};')
        if result.returncode: raise RuntimeError(result.stderr)

    @classmethod
    def tearDownClass(cls):
        result=cls.psql(f'DROP SCHEMA {cls.schema} CASCADE; DROP ROLE {cls.role};')
        if result.returncode: raise RuntimeError(result.stderr)

    def run_sql(self, sql):
        return self.psql(f'BEGIN; SET search_path TO {self.schema};'+FIXTURE+sql+'SET CONSTRAINTS ALL IMMEDIATE; ROLLBACK;')

    def assert_query(self, sql, query, expected):
        result=self.run_sql(sql+'SET CONSTRAINTS ALL IMMEDIATE;'+query)
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertEqual(result.stdout.strip(),expected)

    def assert_rejected(self, sql, message):
        result=self.run_sql(sql)
        self.assertNotEqual(result.returncode,0)
        if message: self.assertIn(message.lower(),result.stderr.lower())

    def consent(self, level='raw'):
        return f"INSERT INTO voice_consents(id,owner_id,level,notice_version,granted_at) VALUES ('{C}','{U}','{level}','v1',CURRENT_TIMESTAMP - INTERVAL '1 day');"

    def sample(self, raw=True):
        columns='id,owner_id,consent_id,captured_at,metadata,metadata_expires_at'
        values=f"'{A}','{U}','{C}',CURRENT_TIMESTAMP - INTERVAL '1 hour','{{}}',CURRENT_TIMESTAMP + INTERVAL '30 days'"
        if raw:
            columns+=',audio_object_key,audio_media_type,audio_sha256,audio_expires_at'
            values+=",'audio/test','audio/webm','"+'a'*64+"',CURRENT_TIMESTAMP + INTERVAL '10 days'"
        return f'INSERT INTO voice_samples({columns}) VALUES ({values});'

    def test_voice_requires_consent(self):
        self.assert_rejected(self.sample(),'active consent')

    def test_metadata_consent_rejects_audio(self):
        self.assert_rejected(self.consent('metadata')+self.sample(),'raw audio requires raw consent')

    def test_metadata_only_sample(self):
        self.assert_query(self.consent('metadata')+self.sample(False),'SELECT count(*) FROM voice_samples;','1')

    def test_retention_limit(self):
        sql=self.sample().replace("INTERVAL '10 days'","INTERVAL '100 days'")
        self.assert_rejected(self.consent()+sql,'retention exceeds policy')

    def test_partial_audio_record_rejected(self):
        sql=self.sample().replace("'"+'a'*64+"'",'NULL')
        self.assert_rejected(self.consent()+sql,'CHECK')

    def test_withdrawal_erases_samples_and_queues_audio(self):
        sql=self.consent()+self.sample()+f"UPDATE voice_consents SET withdrawn_at=CURRENT_TIMESTAMP WHERE id='{C}';"
        self.assert_query(sql,"SELECT (SELECT count(*) FROM voice_samples) || ':' || (SELECT count(*) FROM audio_deletion_jobs);",'0:1')
        self.assert_rejected(sql+self.sample(),'active consent')

    def test_account_erasure_queues_audio(self):
        self.assert_query(self.consent()+self.sample()+f"DELETE FROM users WHERE id='{U}';",'SELECT count(*) FROM audio_deletion_jobs;','1')

    def test_training_export_invalidated_on_withdrawal(self):
        sql=self.consent()+self.sample()+f"""
        INSERT INTO training_exports(id,object_key,expires_at) VALUES ('{X}','datasets/test',CURRENT_TIMESTAMP+INTERVAL '1 day');
        INSERT INTO training_export_samples(export_id,sample_id) VALUES ('{X}','{A}');
        UPDATE voice_consents SET withdrawn_at=CURRENT_TIMESTAMP WHERE id='{C}';
        """
        self.assert_query(sql,"SELECT (SELECT count(*) FROM training_exports WHERE invalidated_at IS NOT NULL) || ':' || (SELECT count(*) FROM audio_deletion_jobs);",'1:2')

    def test_no_identity_sees_no_events(self):
        self.assert_query(event()+f'SET ROLE {self.role};','SELECT count(*) FROM events;','0')

    def test_read_only_sharing_hides_voice_and_private_catalogue(self):
        sql=event()+self.consent()+self.sample()+f"""
        INSERT INTO exercises(id,owner_id,name,category) VALUES ('{X}','{U}','Private','strength');
        INSERT INTO stream_shares(stream_id,owner_id,recipient_id) VALUES ('{S}','{U}','{V}');
        SET LOCAL app.user_id='{V}'; SET ROLE {self.role};
        """
        self.assert_query(sql,"SELECT (SELECT count(*) FROM events) || ':' || (SELECT count(*) FROM voice_samples) || ':' || (SELECT count(*) FROM exercises);",'1:0:0')
        self.assert_rejected(sql+event(F,seq=2,lamport=2),'row-level security')

    def test_share_revocation_hides_stream(self):
        sql=event()+f"""INSERT INTO stream_shares(stream_id,owner_id,recipient_id,revoked_at) VALUES ('{S}','{U}','{V}',CURRENT_TIMESTAMP);
        SET LOCAL app.user_id='{V}'; SET ROLE {self.role};"""
        self.assert_query(sql,'SELECT count(*) FROM events;','0')

    def test_runtime_owner_can_append_but_cannot_edit_events(self):
        sql = f"SET LOCAL app.user_id='{U}'; SET ROLE {self.role};" + event()
        sql += f"UPDATE events SET occurred_at=CURRENT_TIMESTAMP WHERE id='{E}'; DELETE FROM events WHERE id='{E}';"
        self.assert_query(sql, 'SELECT count(*) FROM events;', '1')

    def test_foreign_account_cannot_read_or_append_without_share(self):
        context = f"SET LOCAL app.user_id='{V}'; SET ROLE {self.role};"
        self.assert_query(event() + context, 'SELECT count(*) FROM events;', '0')
        self.assert_rejected(context + event(), 'row-level security')

    def test_runtime_cannot_write_shares_or_consents(self):
        context = f"SET LOCAL app.user_id='{U}'; SET ROLE {self.role};"
        self.assert_rejected(context + self.consent(), 'row-level security')
        self.assert_rejected(context + f"INSERT INTO stream_shares(stream_id,owner_id,recipient_id) VALUES ('{S}','{U}','{V}');", 'row-level security')

    def test_runtime_cannot_read_service_only_tables(self):
        sql = self.consent() + self.sample() + f"""
        INSERT INTO auth_identities(issuer,subject,owner_id) VALUES ('test','subject','{U}');
        INSERT INTO audio_deletion_jobs(object_key) VALUES ('deleted/audio');
        INSERT INTO training_exports(id,object_key,expires_at) VALUES ('{X}','datasets/test',CURRENT_TIMESTAMP+INTERVAL '1 day');
        INSERT INTO training_export_samples(export_id,sample_id) VALUES ('{X}','{A}');
        SET LOCAL app.user_id='{U}'; SET ROLE {self.role};
        """
        tables = ['auth_identities', 'voice_consents', 'voice_samples', 'audio_deletion_jobs', 'training_exports', 'training_export_samples']
        query = 'SELECT ' + ' + '.join(f'(SELECT count(*) FROM {table})' for table in tables) + ';'
        self.assert_query(sql, query, '0')

    def test_transaction_local_identity_does_not_leak_to_next_transaction(self):
        result = self.psql(f"BEGIN; SET search_path TO {self.schema}; SET LOCAL app.user_id='{U}'; COMMIT; SET search_path TO {self.schema}; SELECT requesting_user_id() IS NULL;")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), 't')

    def test_erasure_and_outbox_roll_back_together(self):
        sql = event() + self.consent() + self.sample() + f"""
        SAVEPOINT before_erasure;
        DELETE FROM users WHERE id='{U}';
        ROLLBACK TO SAVEPOINT before_erasure;
        """
        self.assert_query(sql, "SELECT (SELECT count(*) FROM events) || ':' || (SELECT count(*) FROM voice_samples) || ':' || (SELECT count(*) FROM audio_deletion_jobs);", '1:1:0')

    def test_export_cannot_outlive_audio_retention(self):
        sql=self.consent()+self.sample()+f"""
        INSERT INTO training_exports(id,object_key,expires_at) VALUES ('{X}','datasets/test',CURRENT_TIMESTAMP+INTERVAL '11 days');
        INSERT INTO training_export_samples(export_id,sample_id) VALUES ('{X}','{A}');
        """
        self.assert_rejected(sql,'training export requires unexpired sample')

    def test_consent_cannot_be_upgraded_in_place(self):
        self.assert_rejected(self.consent('metadata')+f"UPDATE voice_consents SET level='raw' WHERE id='{C}';",'only be withdrawn')

    def test_expired_sample_cannot_be_ingested(self):
        metadata = self.sample(False).replace("INTERVAL '30 days'", "INTERVAL '-1 minute'")
        audio = self.sample().replace("INTERVAL '10 days'", "INTERVAL '-1 minute'")
        self.assert_rejected(self.consent() + metadata, 'expired voice data')
        self.assert_rejected(self.consent() + audio, 'expired voice data')

    def test_capture_time_cannot_extend_retention(self):
        sql = self.consent() + self.sample() + f"UPDATE voice_samples SET captured_at=CURRENT_TIMESTAMP, metadata_expires_at=CURRENT_TIMESTAMP+INTERVAL '12 months' WHERE id='{A}';"
        self.assert_rejected(sql, 'capture identity is immutable')

    def test_new_erasure_request_reopens_completed_job(self):
        sql = self.consent() + self.sample() + f"""
        INSERT INTO audio_deletion_jobs(object_key,completed_at) VALUES ('audio/test',CURRENT_TIMESTAMP);
        DELETE FROM voice_samples WHERE id='{A}';
        """
        self.assert_query(sql, 'SELECT count(*) FROM audio_deletion_jobs WHERE completed_at IS NULL;', '1')

    def test_export_invalidation_reopens_completed_job(self):
        sql = self.consent() + self.sample() + f"""
        INSERT INTO training_exports(id,object_key,expires_at) VALUES ('{X}','datasets/test',CURRENT_TIMESTAMP+INTERVAL '1 day');
        INSERT INTO training_export_samples(export_id,sample_id) VALUES ('{X}','{A}');
        INSERT INTO audio_deletion_jobs(object_key,completed_at) VALUES ('datasets/test',CURRENT_TIMESTAMP);
        UPDATE voice_samples SET metadata='{{}}' WHERE id='{A}';
        """
        self.assert_query(sql, 'SELECT count(*) FROM audio_deletion_jobs WHERE completed_at IS NULL;', '1')

    def test_export_deletion_reopens_completed_job(self):
        sql = f"""
        INSERT INTO training_exports(id,object_key,expires_at) VALUES ('{X}','datasets/test',CURRENT_TIMESTAMP+INTERVAL '1 day');
        INSERT INTO audio_deletion_jobs(object_key,completed_at) VALUES ('datasets/test',CURRENT_TIMESTAMP);
        DELETE FROM training_exports WHERE id='{X}';
        """
        self.assert_query(sql, 'SELECT count(*) FROM audio_deletion_jobs WHERE completed_at IS NULL;', '1')

    def test_audio_removal_queues_deletion_and_preserves_metadata(self):
        sql = self.consent() + self.sample() + f"""
        UPDATE voice_samples SET audio_object_key=NULL,audio_media_type=NULL,audio_sha256=NULL,audio_expires_at=NULL WHERE id='{A}';
        """
        self.assert_query(sql, "SELECT (SELECT count(*) FROM voice_samples WHERE audio_object_key IS NULL) || ':' || (SELECT count(*) FROM audio_deletion_jobs WHERE completed_at IS NULL);", '1:1')

try:
    from jsonschema import Draft202012Validator, FormatChecker
except ImportError:
    Draft202012Validator=None

@unittest.skipUnless(Draft202012Validator, 'install tests/requirements.txt for contract checks')
class ContractChecks(unittest.TestCase):
    def setUp(self):
        schema=json.loads((ROOT/'database/contracts/event-v1.schema.json').read_text())
        Draft202012Validator.check_schema(schema)
        self.validator=Draft202012Validator(schema,format_checker=FormatChecker())
        self.example=json.loads((ROOT/'database/contracts/example-set-command.json').read_text())

    def test_example(self): self.validator.validate(self.example)

    def test_rejects_transcript_in_workout_event(self):
        example=copy.deepcopy(self.example)
        example['payload']['transcript']='private voice data'
        self.assertFalse(self.validator.is_valid(example))

    def test_rejects_invalid_uuid_or_measurement_type(self):
        example=copy.deepcopy(self.example)
        example['id']='bad-id'
        self.assertFalse(self.validator.is_valid(example))
        example=copy.deepcopy(self.example)
        example['payload']['operations'][0]['set']['actual'][0]['value']='forty'
        self.assertFalse(self.validator.is_valid(example))

    def test_undo(self):
        example=copy.deepcopy(self.example)
        example.update(event_type='undo', target_event_id=E, payload={})
        self.validator.validate(example)

    def test_restore_and_empty_control_payload_contract(self):
        example = copy.deepcopy(self.example)
        example.update(event_type='restore', target_event_id=E, payload={})
        self.validator.validate(example)
        example['payload']['source'] = 'manual'
        self.assertFalse(self.validator.is_valid(example))

    def test_unknown_contract_version_or_operation_rejected(self):
        for field in ('version', 'operation'):
            with self.subTest(field=field):
                example = copy.deepcopy(self.example)
                if field == 'version':
                    example['schema_version'] = 2
                else:
                    example['payload']['operations'][0]['op'] = 'unknown.operation'
                self.assertFalse(self.validator.is_valid(example))

    def test_clock_contract_rejects_unsafe_or_fractional_values(self):
        for field in ('device_sequence', 'lamport'):
            for value in (0, -1, 1.5, 9007199254740992):
                with self.subTest(field=field, value=value):
                    example = copy.deepcopy(self.example)
                    example[field] = value
                    self.assertFalse(self.validator.is_valid(example))

    def test_nested_set_cannot_carry_voice_metadata(self):
        example = copy.deepcopy(self.example)
        example['payload']['operations'][0]['set']['transcript'] = 'private voice data'
        self.assertFalse(self.validator.is_valid(example))


    def test_superset_routine_snapshot_and_cardio(self):
        example=copy.deepcopy(self.example)
        group={'id':C,'label':'Superset A','kind':'superset','position':0,'rest_seconds':60}
        block={'id':X,'exercise_id':A,'exercise_name':'Custom run','category':'cardio','position':0,'group_id':C,'notes':''}
        cardio_set=copy.deepcopy(example['payload']['operations'][0]['set'])
        cardio_set.update(block_id=X,status='planned',performed_at=None,actual=[],targets=[{'measurement_id':'00000000-0000-4000-8000-000000000005','code':'distance','label':'Distance','dimension':'length','value':5,'unit':'km'}])
        snapshot={'routine_id':T,'at_event_id':F,'name':'Mixed training','notes':'','groups':[group],'blocks':[block],'sets':[cardio_set]}
        example['payload']={'source':'template','operations':[{'op':'workout.create','name':'Today','notes':'','started_at':'2026-11-17T10:00:00Z','timezone':'Europe/London','routine_snapshot':snapshot},{'op':'group.put','group':group},{'op':'block.put','block':block},{'op':'set.put','set':cardio_set,'corrects_event_id':None}]}
        self.validator.validate(example)
        block['restSeconds'] = 75
        self.validator.validate(example)
        block['restSeconds'] = -1
        self.assertFalse(self.validator.is_valid(example))

    def test_voice_metadata_contract(self):
        schema=json.loads((ROOT/'database/contracts/voice-metadata-v1.schema.json').read_text())
        Draft202012Validator.check_schema(schema)
        validator=Draft202012Validator(schema,format_checker=FormatChecker())
        data={'schema_version':1,'recognizer':{'name':'example','version':'1','execution':'on_device'},'locale':'en-GB','transcript':'forty kilos ten reps','tokens':[{'text':'forty','kind':'weight','confidence':92}],'latency_ms':150,'confirmation':'accepted'}
        validator.validate(data)
        data['tokens'][0]['confidence']=101
        self.assertFalse(validator.is_valid(data))

if __name__=='__main__': unittest.main()
