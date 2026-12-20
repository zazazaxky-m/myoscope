package id.myoscope.auth.consent;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import java.time.Instant;
import java.util.UUID;
import org.springframework.data.domain.Persistable;

/** Record of a consent given under UU PDP, with the policy version the user agreed to. */
@Entity
@Table(name = "consents")
public class Consent implements Persistable<UUID> {

    public static final String HEALTH_DATA_PROCESSING = "health_data_processing";
    public static final String RESEARCH_PARTICIPATION = "research_participation";

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(nullable = false)
    private String purpose;

    @Column(name = "policy_version", nullable = false)
    private String policyVersion;

    @Column(name = "granted_at", nullable = false)
    private Instant grantedAt;

    @Column(name = "withdrawn_at")
    private Instant withdrawnAt;

    @Transient
    private boolean isNew = true;

    protected Consent() {}

    public Consent(UUID userId, String purpose, String policyVersion, Instant grantedAt) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.purpose = purpose;
        this.policyVersion = policyVersion;
        this.grantedAt = grantedAt;
    }

    @PostLoad
    @PostPersist
    void markNotNew() {
        isNew = false;
    }

    @Override
    public boolean isNew() {
        return isNew;
    }

    @Override
    public UUID getId() {
        return id;
    }

    public String getPurpose() {
        return purpose;
    }

    public String getPolicyVersion() {
        return policyVersion;
    }

    public Instant getGrantedAt() {
        return grantedAt;
    }

    public Instant getWithdrawnAt() {
        return withdrawnAt;
    }
}
