import { open } from '@op-engineering/op-sqlite';
import type { Sql } from './migrations';

export const db = open({ name: 'dastakpos.db' }) as unknown as Sql;
