//! The desktop pet's bond with a character, stored as the frontend's JSON (`petBond.ts` checks
//! every field when it reads it back).

use super::*;

impl MemoryDb {
    /// The stored bond of `char_id`, if the pet ever met this character.
    pub fn get_pet_bond(&self, char_id: &str) -> Result<Option<String>, rusqlite::Error> {
        let conn = self.conn.lock();
        conn.query_row(
            "SELECT state FROM pet_bond WHERE character_id = ?1",
            params![char_id],
            |row| row.get(0),
        )
        .optional()
    }

    pub fn save_pet_bond(&self, char_id: &str, state: &str) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock();
        conn.execute(
            "INSERT INTO pet_bond (character_id, state, updated_at) VALUES (?1, ?2, strftime('%s','now'))
             ON CONFLICT(character_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at",
            params![char_id, state],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pet_bond_round_trips_and_overwrites() {
        let db = MemoryDb::new_in_memory().expect("in-memory db failed");
        assert_eq!(db.get_pet_bond("shiori").unwrap(), None);
        db.save_pet_bond("shiori", r#"{"points":3}"#).unwrap();
        db.save_pet_bond("shiori", r#"{"points":7}"#).unwrap();
        assert_eq!(
            db.get_pet_bond("shiori").unwrap().as_deref(),
            Some(r#"{"points":7}"#)
        );
        assert_eq!(db.get_pet_bond("sota").unwrap(), None);
    }
}
