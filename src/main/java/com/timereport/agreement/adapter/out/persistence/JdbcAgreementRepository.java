package com.timereport.agreement.adapter.out.persistence;

import com.timereport.agreement.application.port.out.AgreementRepository;
import com.timereport.agreement.domain.AgreementAcceptance;
import com.timereport.agreement.domain.AgreementTerms;
import jakarta.enterprise.context.ApplicationScoped;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@ApplicationScoped
public class JdbcAgreementRepository implements AgreementRepository {
    private static final String SELECT = """
            SELECT id, version, digest, terms_text, company_name, organization_number,
                   representative_name, account_email, accepted_at, subprocessor_version,
                   (SELECT terms_text FROM subprocessor_publications WHERE version = subprocessor_version) AS list_text
            FROM processing_agreement_acceptances WHERE account_id = ?
            """;
    private static final String VERSION = " AND version = ? AND digest = ?";
    private final DataSource dataSource;

    public JdbcAgreementRepository(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @Override
    public Optional<AgreementTerms> latestPublication() {
        try (var connection = dataSource.getConnection(); var query = connection.prepareStatement("""
                SELECT version, digest, terms_text FROM processing_agreement_publications
                ORDER BY publication_id DESC LIMIT 1
                """); var rows = query.executeQuery()) {
            return rows.next() ? Optional.of(AgreementTerms.builder().version(rows.getString("version"))
                    .digest(rows.getString("digest")).text(rows.getString("terms_text")).build()) : Optional.empty();
        } catch (SQLException e) {
            throw databaseError(e);
        }
    }

    @Override
    public boolean publish(AgreementTerms terms, UUID administrator) {
        try (var connection = dataSource.getConnection(); var insert = connection.prepareStatement("""
                INSERT INTO processing_agreement_publications (version, digest, terms_text, published_by)
                VALUES (?, ?, ?, ?) ON CONFLICT (version) DO NOTHING
                """)) {
            insert.setString(1, terms.version());
            insert.setString(2, terms.digest());
            insert.setString(3, terms.text());
            insert.setObject(4, administrator);
            return insert.executeUpdate() == 1;
        } catch (SQLException e) {
            throw databaseError(e);
        }
    }

    @Override
    public AgreementTerms subprocessors() {
        try (var connection = dataSource.getConnection(); var query = connection.prepareStatement("""
                SELECT version, terms_text FROM subprocessor_publications ORDER BY publication_id DESC LIMIT 1
                """); var rows = query.executeQuery()) {
            if (!rows.next()) throw new IllegalStateException("Förteckningen över underbiträden saknas.");
            return AgreementTerms.finalized(rows.getString("version"), rows.getString("terms_text"));
        } catch (SQLException e) {
            throw databaseError(e);
        }
    }

    @Override
    public boolean publishSubprocessors(AgreementTerms list, UUID administrator) {
        try (var connection = dataSource.getConnection(); var insert = connection.prepareStatement("""
                INSERT INTO subprocessor_publications (version, terms_text, published_by)
                VALUES (?, ?, ?) ON CONFLICT (version) DO NOTHING
                """)) {
            insert.setString(1, list.version());
            insert.setString(2, list.text());
            insert.setObject(3, administrator);
            return insert.executeUpdate() == 1;
        } catch (SQLException e) {
            throw databaseError(e);
        }
    }

    @Override
    public List<AgreementAcceptance> history(UUID accountId) {
        try (var connection = dataSource.getConnection();
             var statement = connection.prepareStatement(SELECT + " ORDER BY accepted_at DESC, id DESC")) {
            statement.setObject(1, accountId);
            try (var rows = statement.executeQuery()) {
                var accepted = new ArrayList<AgreementAcceptance>();
                while (rows.next()) accepted.add(read(rows));
                return List.copyOf(accepted);
            }
        } catch (SQLException e) {
            throw databaseError(e);
        }
    }

    @Override
    public Optional<AgreementAcceptance> find(UUID accountId, UUID acceptanceId) {
        try (var connection = dataSource.getConnection(); var statement = connection.prepareStatement(SELECT + " AND id = ?")) {
            statement.setObject(1, accountId);
            statement.setObject(2, acceptanceId);
            try (var rows = statement.executeQuery()) {
                return rows.next() ? Optional.of(read(rows)) : Optional.empty();
            }
        } catch (SQLException e) {
            throw databaseError(e);
        }
    }

    @Override
    public boolean accepted(UUID accountId, AgreementTerms terms) {
        try (var connection = dataSource.getConnection(); var statement = connection.prepareStatement(
                "SELECT 1 FROM processing_agreement_acceptances WHERE account_id = ?" + VERSION)) {
            statement.setObject(1, accountId);
            statement.setString(2, terms.version());
            statement.setString(3, terms.digest());
            try (var rows = statement.executeQuery()) {
                return rows.next();
            }
        } catch (SQLException e) {
            throw databaseError(e);
        }
    }

    @Override
    public boolean hasOnlyEarlierAcceptances(UUID accountId, AgreementTerms terms) {
        try (var connection = dataSource.getConnection(); var query = connection.prepareStatement("""
                SELECT count(*) > 0 AND NOT bool_or(version = ? AND digest = ?)
                FROM processing_agreement_acceptances WHERE account_id = ?
                """)) {
            query.setString(1, terms.version());
            query.setString(2, terms.digest());
            query.setObject(3, accountId);
            try (var rows = query.executeQuery()) {
                rows.next();
                return rows.getBoolean(1);
            }
        } catch (SQLException e) {
            throw databaseError(e);
        }
    }

    @Override
    public Optional<AgreementAcceptance> accept(UUID accountId, AgreementTerms terms, String companyName, String organizationNumber,
                                      String representativeName, Instant acceptedAt, String subprocessorVersion) {
        try (var connection = dataSource.getConnection(); var insert = connection.prepareStatement("""
                INSERT INTO processing_agreement_acceptances
                    (id, version, digest, terms_text, company_name, organization_number, representative_name,
                     accepted_at, account_id, account_email, subprocessor_version)
                SELECT ?, ?, ?, ?, ?, ?, ?, ?, id, email, list.version
                FROM accounts CROSS JOIN (
                    SELECT version FROM subprocessor_publications ORDER BY publication_id DESC LIMIT 1
                ) list
                WHERE id = ? AND list.version = ?
                ON CONFLICT (account_id, version, digest) DO NOTHING
                """)) {
            insert.setObject(1, UUID.randomUUID());
            insert.setString(2, terms.version());
            insert.setString(3, terms.digest());
            insert.setString(4, terms.text());
            insert.setString(5, companyName);
            insert.setString(6, organizationNumber);
            insert.setString(7, representativeName);
            insert.setTimestamp(8, Timestamp.from(acceptedAt));
            insert.setObject(9, accountId);
            insert.setString(10, subprocessorVersion);
            insert.executeUpdate();
            return byVersion(connection, accountId, terms);
        } catch (SQLException e) {
            throw databaseError(e);
        }
    }

    private Optional<AgreementAcceptance> byVersion(Connection connection, UUID accountId, AgreementTerms terms) throws SQLException {
        try (var statement = connection.prepareStatement(SELECT + VERSION)) {
            statement.setObject(1, accountId);
            statement.setString(2, terms.version());
            statement.setString(3, terms.digest());
            try (var rows = statement.executeQuery()) {
                return rows.next() ? Optional.of(read(rows)) : Optional.empty();
            }
        }
    }

    private AgreementAcceptance read(ResultSet row) throws SQLException {
        return AgreementAcceptance.builder().id(row.getObject("id", UUID.class))
                .terms(AgreementTerms.builder().version(row.getString("version")).digest(row.getString("digest"))
                        .text(row.getString("terms_text")).build())
                .companyName(row.getString("company_name")).organizationNumber(row.getString("organization_number"))
                .representativeName(row.getString("representative_name")).accountEmail(row.getString("account_email"))
                .acceptedAt(row.getTimestamp("accepted_at").toInstant())
                .subprocessorVersion(row.getString("subprocessor_version")).subprocessorText(row.getString("list_text"))
                .build();
    }

    private IllegalStateException databaseError(SQLException e) {
        return new IllegalStateException("Biträdesavtalet kunde inte läsas eller sparas.", e);
    }
}
