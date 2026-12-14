package storage

import "context"

// Shared names contain only the public nickname, never account/email data.
func (p *PostgreSQLStorage) SaveDisplayName(ctx context.Context, namespace, userID, name string) error {
	_, err := p.pool.Exec(ctx, `INSERT INTO shared_display_names(namespace,user_id,nickname)
 VALUES($1,$2,$3) ON CONFLICT(namespace,user_id) DO UPDATE
 SET nickname=EXCLUDED.nickname,updated_at=NOW() WHERE shared_display_names.nickname<>EXCLUDED.nickname`, namespace, userID, name)
	return err
}

func (p *PostgreSQLStorage) FriendDisplayNames(ctx context.Context, namespace string, ids []string) (map[string]string, error) {
	// The caller supplies only IDs returned by the authenticated upstream friend
	// graph. Old shared match profiles provide names before both users reopen the lobby.
	rows, err := p.pool.Query(ctx, `SELECT ids.user_id, COALESCE(n.nickname, (
 SELECT p.nickname FROM match_seats s JOIN matches m ON m.runtime_id=s.runtime_id
 JOIN match_cosmetic_profiles p ON p.runtime_id=s.runtime_id AND p.seat=s.seat
 WHERE s.user_id=ids.user_id AND m.namespace=$1 AND p.nickname<>''
 ORDER BY m.created_at DESC,m.runtime_id DESC LIMIT 1
 ),'') FROM unnest($2::text[]) AS ids(user_id)
 LEFT JOIN shared_display_names n ON n.namespace=$1 AND n.user_id=ids.user_id`, namespace, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	names := map[string]string{}
	for rows.Next() {
		var id, name string
		if err := rows.Scan(&id, &name); err != nil {
			return nil, err
		}
		if name != "" {
			names[id] = name
		}
	}
	return names, rows.Err()
}
