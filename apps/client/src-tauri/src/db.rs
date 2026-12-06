use std::sync::Mutex;

use rusqlite::{params_from_iter, types::Value as Sql, types::ValueRef, Connection};
use serde_json::{Map, Value};
use tauri::{Manager, State};

pub struct Db(Mutex<Connection>);

/// Opens `carify.db` in the app data dir.
pub fn open(app: &tauri::AppHandle) -> Result<Db, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;

    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

    let conn = Connection::open(dir.join("carify.db")).map_err(|e| e.to_string())?;

    setup(&conn)?;

    Ok(Db(Mutex::new(conn)))
}

fn setup(conn: &Connection) -> Result<(), String> {
    // Merge can deliver children before their parents, and v1 never relied on cascades.
    conn.execute_batch("PRAGMA foreign_keys = OFF").map_err(|e| e.to_string())
}

/// A webview reload can drop JS mid-transaction; the one connection would stay inside it for good.
fn reset(conn: &Connection) -> Result<(), String> {
    if !conn.is_autocommit() {
        conn.execute_batch("ROLLBACK").map_err(|e| e.to_string())?;
    }

    Ok(())
}

fn to_sql(v: &Value) -> Result<Sql, String> {
    Ok(match v {
        Value::Null => Sql::Null,
        Value::Bool(b) => Sql::Integer(i64::from(*b)),
        Value::Number(n) => match n.as_i64() {
            Some(i) => Sql::Integer(i),
            None => Sql::Real(n.as_f64().ok_or("number out of range")?),
        },
        Value::String(s) => Sql::Text(s.clone()),
        _ => return Err("unsupported parameter type".into()),
    })
}

fn execute(conn: &Connection, sql: &str, params: &[Value]) -> Result<u64, String> {
    if params.is_empty() {
        // Lets multi-statement migrations and BEGIN/COMMIT/ROLLBACK run as one call.
        conn.execute_batch(sql).map_err(|e| e.to_string())?;

        return Ok(conn.changes());
    }

    let values = params.iter().map(to_sql).collect::<Result<Vec<_>, _>>()?;

    let n = conn.execute(sql, params_from_iter(values)).map_err(|e| e.to_string())?;

    Ok(n as u64)
}

fn select(conn: &Connection, sql: &str, params: &[Value]) -> Result<Vec<Map<String, Value>>, String> {
    let values = params.iter().map(to_sql).collect::<Result<Vec<_>, _>>()?;

    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;

    let names: Vec<String> = stmt.column_names().map(str::to_string).collect();

    let mut rows = stmt.query(params_from_iter(values)).map_err(|e| e.to_string())?;

    let mut out = Vec::new();

    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let mut map = Map::new();

        for (i, name) in names.iter().enumerate() {
            let v = match row.get_ref(i).map_err(|e| e.to_string())? {
                ValueRef::Null => Value::Null,
                ValueRef::Integer(n) => Value::from(n),
                ValueRef::Real(f) => Value::from(f),
                ValueRef::Text(t) => Value::from(String::from_utf8_lossy(t).into_owned()),
                ValueRef::Blob(_) => return Err(format!("column {name} is a blob; not supported")),
            };

            map.insert(name.clone(), v);
        }

        out.push(map);
    }

    Ok(out)
}

#[tauri::command]
pub fn db_execute(db: State<Db>, sql: String, params: Vec<Value>) -> Result<u64, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;

    execute(&conn, &sql, &params)
}

/// Called once when JS opens the database: ends a transaction an earlier page load left open.
#[tauri::command]
pub fn db_reset(db: State<Db>) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;

    reset(&conn)
}

#[tauri::command]
pub fn db_select(db: State<Db>, sql: String, params: Vec<Value>) -> Result<Vec<Map<String, Value>>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;

    select(&conn, &sql, &params)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn mem() -> Connection {
        let conn = Connection::open_in_memory().unwrap();

        setup(&conn).unwrap();

        conn
    }

    #[test]
    fn rollback_leaves_no_rows() {
        let conn = mem();

        execute(&conn, "CREATE TABLE t (a INTEGER)", &[]).unwrap();
        execute(&conn, "BEGIN", &[]).unwrap();
        execute(&conn, "INSERT INTO t VALUES (?)", &[json!(1)]).unwrap();
        execute(&conn, "ROLLBACK", &[]).unwrap();

        let rows = select(&conn, "SELECT COUNT(*) AS n FROM t", &[]).unwrap();

        assert_eq!(rows[0]["n"], json!(0));
    }

    #[test]
    fn reset_ends_a_transaction_left_open() {
        let conn = mem();

        execute(&conn, "CREATE TABLE t (a INTEGER)", &[]).unwrap();
        execute(&conn, "BEGIN", &[]).unwrap();
        execute(&conn, "INSERT INTO t VALUES (?)", &[json!(1)]).unwrap();

        reset(&conn).unwrap();

        assert!(conn.is_autocommit());

        // Nothing from the abandoned transaction survives, and a new one can start.
        execute(&conn, "BEGIN", &[]).unwrap();
        execute(&conn, "COMMIT", &[]).unwrap();

        let rows = select(&conn, "SELECT COUNT(*) AS n FROM t", &[]).unwrap();

        assert_eq!(rows[0]["n"], json!(0));

        reset(&conn).unwrap();
    }

    #[test]
    fn params_round_trip() {
        let conn = mem();

        execute(&conn, "CREATE TABLE t (n, i, r, s, b)", &[]).unwrap();

        let changed = execute(
            &conn,
            "INSERT INTO t VALUES (?, ?, ?, ?, ?)",
            &[json!(null), json!(7), json!(1.5), json!("héllo"), json!(true)],
        )
        .unwrap();

        assert_eq!(changed, 1);

        let rows = select(&conn, "SELECT * FROM t WHERE i = ?", &[json!(7)]).unwrap();

        assert_eq!(
            Value::Object(rows[0].clone()),
            json!({ "n": null, "i": 7, "r": 1.5, "s": "héllo", "b": 1 })
        );
    }

    #[test]
    fn blob_is_an_error() {
        let conn = mem();

        assert!(select(&conn, "SELECT x'00' AS b", &[]).is_err());
    }

    #[test]
    fn multi_statement_execute_works() {
        let conn = mem();

        execute(&conn, "CREATE TABLE a (x); CREATE TABLE b (y); PRAGMA user_version = 3", &[]).unwrap();

        let rows = select(&conn, "PRAGMA user_version", &[]).unwrap();

        assert_eq!(rows[0]["user_version"], json!(3));
    }
}
