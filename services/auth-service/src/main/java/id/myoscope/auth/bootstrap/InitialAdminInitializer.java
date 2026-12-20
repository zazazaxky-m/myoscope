package id.myoscope.auth.bootstrap;

import id.myoscope.auth.account.AccountService;
import id.myoscope.auth.config.MyoscopeProperties;
import id.myoscope.auth.web.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** Creates the first admin from INITIAL_ADMIN_EMAIL / INITIAL_ADMIN_PASSWORD when no active admin exists. */
@Component
public class InitialAdminInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(InitialAdminInitializer.class);

    private final AccountService accounts;
    private final MyoscopeProperties.InitialAdmin config;

    public InitialAdminInitializer(AccountService accounts, MyoscopeProperties properties) {
        this.accounts = accounts;
        this.config = properties.initialAdmin();
    }

    @Override
    public void run(ApplicationArguments args) {
        if (isBlank(config.email()) || isBlank(config.password())) {
            log.info("initial_admin_not_configured");
            return;
        }
        boolean created;
        try {
            created = accounts.createInitialAdmin(config.email(), config.password(), config.fullName());
        } catch (ApiException e) {
            String reason = e.errors().isEmpty() ? e.getMessage()
                    : e.errors().getFirst().field() + " " + e.errors().getFirst().message();
            throw new IllegalStateException("Initial admin rejected (" + e.code() + "): " + reason, e);
        }
        log.info(created ? "initial_admin_created" : "initial_admin_skipped_admin_exists");
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }
}
