
import { open } from 'react-native-nitro-sqlite';

const DATABASE_NAME = 'dastakpos.sqlite';

const database = open({
  name: DATABASE_NAME,
});

export default database;
