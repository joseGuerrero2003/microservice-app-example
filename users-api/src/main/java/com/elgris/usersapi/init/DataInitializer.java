package com.elgris.usersapi.init;

import com.elgris.usersapi.models.User;
import com.elgris.usersapi.models.UserRole;
import com.elgris.usersapi.repository.UserRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

/**
 * Siembra los usuarios de ejemplo de forma idempotente.
 * Reemplaza a data.sql: funciona tanto en H2 (tests) como en PostgreSQL (runtime)
 * y no duplica datos al reiniciar (clave para persistencia + RollingUpdate).
 */
@Component
public class DataInitializer implements CommandLineRunner {

    private final UserRepository userRepository;

    public DataInitializer(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    public void run(String... args) {
        if (userRepository.count() > 0) {
            return; // ya inicializado: no volver a insertar
        }
        userRepository.save(buildUser("admin", "Foo", "Bar", UserRole.ADMIN));
        userRepository.save(buildUser("johnd", "John", "Doe", UserRole.USER));
        userRepository.save(buildUser("janed", "Jane", "Doe", UserRole.USER));
    }

    private User buildUser(String username, String firstname, String lastname, UserRole role) {
        User user = new User();
        user.setUsername(username);
        user.setFirstname(firstname);
        user.setLastname(lastname);
        user.setRole(role);
        return user;
    }
}
