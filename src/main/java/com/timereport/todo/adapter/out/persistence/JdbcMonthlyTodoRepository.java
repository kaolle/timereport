package com.timereport.todo.adapter.out.persistence;

import com.timereport.authentication.application.port.in.AccountIdentity;
import com.timereport.todo.application.port.out.MonthlyTodoRepository;
import com.timereport.todo.domain.MonthlyTodo;
import jakarta.enterprise.context.ApplicationScoped;

import javax.sql.DataSource;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@ApplicationScoped
public class JdbcMonthlyTodoRepository implements MonthlyTodoRepository {
    private final DataSource dataSource;
    private final AccountIdentity identity;

    public JdbcMonthlyTodoRepository(DataSource dataSource, AccountIdentity identity) {
        this.dataSource = dataSource;
        this.identity = identity;
    }

    @Override
    public List<MonthlyTodo> list(YearMonth month) {
        return query(month, """
                SELECT * FROM monthly_todos WHERE account_id = ? AND month = ? AND description <> ''
                ORDER BY position, id
                """);
    }

    @Override
    public Optional<MonthlyTodo> find(YearMonth month, UUID id) {
        return query(month, "SELECT * FROM monthly_todos WHERE account_id = ? AND month = ? AND id = ?", id)
                .stream().findFirst();
    }

    private List<MonthlyTodo> query(YearMonth month, String sql, UUID... ids) {
        try (var connection = dataSource.getConnection(); var statement = connection.prepareStatement(sql)) {
            statement.setObject(1, identity.accountId());
            statement.setObject(2, month.atDay(1));
            if (ids.length > 0) statement.setObject(3, ids[0]);
            try (var rows = statement.executeQuery()) {
                var result = new ArrayList<MonthlyTodo>();
                while (rows.next()) result.add(read(month, rows));
                return List.copyOf(result);
            }
        } catch (SQLException failure) {
            throw new IllegalStateException("Uppgifterna kunde inte hämtas.", failure);
        }
    }

    @Override
    public Optional<MonthlyTodo> save(MonthlyTodo item) {
        boolean create = item.version() == 1;
        String sql = create ? """
                INSERT INTO monthly_todos (position, description, done, version, last_change_id, account_id, month, id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (account_id, id) DO NOTHING RETURNING *
                """ : """
                UPDATE monthly_todos SET position = ?, description = ?, done = ?, version = ?, last_change_id = ?
                WHERE account_id = ? AND month = ? AND id = ? AND version = ? AND last_change_id <> ?
                RETURNING *
                """;
        try (var connection = dataSource.getConnection(); var statement = connection.prepareStatement(sql)) {
            statement.setInt(1, item.position());
            statement.setString(2, item.text());
            statement.setBoolean(3, item.done());
            statement.setInt(4, item.version());
            statement.setObject(5, item.changeId());
            statement.setObject(6, identity.accountId());
            statement.setObject(7, item.month().atDay(1));
            statement.setObject(8, item.id());
            if (!create) {
                statement.setInt(9, item.version() - 1);
                statement.setObject(10, item.changeId());
            }
            try (var rows = statement.executeQuery()) {
                return rows.next() ? Optional.of(read(item.month(), rows)) : Optional.empty();
            }
        } catch (SQLException failure) {
            throw new IllegalStateException("Uppgiften kunde inte sparas.", failure);
        }
    }

    private MonthlyTodo read(YearMonth month, ResultSet row) throws SQLException {
        return MonthlyTodo.builder().id(row.getObject("id", UUID.class)).month(month)
                .position(row.getInt("position")).text(row.getString("description"))
                .done(row.getBoolean("done")).version(row.getInt("version"))
                .changeId(row.getObject("last_change_id", UUID.class)).build();
    }
}
