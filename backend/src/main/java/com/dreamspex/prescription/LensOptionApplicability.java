
package com.dreamspex.prescription;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "lens_option_applicabilities")
public class LensOptionApplicability {

    @Id
    private String id = UUID.randomUUID().toString();

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lens_option_id", nullable = false)
    private LensOption option;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lens_category_id", nullable = false)
    private LensCategory lensCategory;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "lens_type_id")
    private LensOption lensType;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }

    public String getId() { return id; }

    public LensOption getOption() { return option; }
    public void setOption(LensOption value) { option = value; }

    public LensCategory getLensCategory() { return lensCategory; }
    public void setLensCategory(LensCategory value) { lensCategory = value; }

    public LensOption getLensType() { return lensType; }
    public void setLensType(LensOption value) { lensType = value; }
}
