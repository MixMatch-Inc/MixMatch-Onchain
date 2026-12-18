import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../hooks/useAuth';
import { loginUser, registerUser } from '../services/auth-client';
import { startSocialLogin } from '../services/settings-client';

interface Props {
  children: React.ReactNode;
}

type AuthField = 'email' | 'password';

export default function AuthShell({ children }: Props) {
  const { user, isLoading, setAuth } = useAuth();
  const [isRegistering, setIsRegistering] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AuthField, string>>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user) {
      setEmail('');
      setPassword('');
      setIsRegistering(false);
      setError('');
    }
  }, [user]);

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (user) {
    return <>{children}</>;
  }

  const handleSocialLogin = async (provider: 'google' | 'apple') => {
    setError('');
    setFieldErrors({});
    setSubmitting(true);
    try {
      setAuth(await startSocialLogin(provider));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    setError('');
    setFieldErrors({});

    const schema = isRegistering ? registerSchema : loginSchema;
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) {
      const errors: Partial<Record<AuthField, string>> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if ((field === 'email' || field === 'password') && !errors[field]) {
          errors[field] = issue.message;
        }
      }
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const response = isRegistering
        ? await registerUser(parsed.data)
        : await loginUser(parsed.data);
      setEmail(parsed.data.email);
      setAuth(response);
      setEmail('');
      setPassword('');
      setIsRegistering(false);
      setError('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>MixMatch Onchain</Text>
      <Text style={styles.subtitle}>{isRegistering ? 'Create Account' : 'Sign In'}</Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TextInput
        style={styles.input}
        placeholder="Email"
        placeholderTextColor="#999"
        value={email}
        onChangeText={setEmail}
        editable={!submitting}
        autoCapitalize="none"
        keyboardType="email-address"
        testID="email-input"
      />
      {fieldErrors.email ? (
        <Text style={styles.fieldError} testID="email-error">
          {fieldErrors.email}
        </Text>
      ) : null}
      <TextInput
        style={styles.input}
        placeholder="Password"
        placeholderTextColor="#999"
        value={password}
        onChangeText={setPassword}
        editable={!submitting}
        secureTextEntry
        testID="password-input"
      />
      {fieldErrors.password ? (
        <Text style={styles.fieldError} testID="password-error">
          {fieldErrors.password}
        </Text>
      ) : null}

      <TouchableOpacity
        style={styles.button}
        onPress={() => void handleSubmit()}
        disabled={submitting}
        testID="submit-button"
      >
        <Text style={styles.buttonText}>
          {submitting ? 'Please wait...' : isRegistering ? 'Register' : 'Log In'}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.button, styles.socialButton]}
        onPress={() => void handleSocialLogin('google')}
        disabled={submitting}
        testID="google-signin-button"
      >
        <Text style={styles.socialButtonText}>Continue with Google</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.button, styles.socialButton]}
        onPress={() => void handleSocialLogin('apple')}
        disabled={submitting}
        testID="apple-signin-button"
      >
        <Text style={styles.socialButtonText}>Continue with Apple</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => {
          setError('');
          setIsRegistering((prev) => !prev);
        }}
        disabled={submitting}
      >
        <Text style={styles.switchText}>
          {isRegistering ? 'Already have an account? Sign In' : "Don't have an account? Register"}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: '#fff',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 24,
    color: '#666',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    fontSize: 16,
  },
  error: {
    color: '#e00',
    textAlign: 'center',
    marginBottom: 12,
  },
  fieldError: {
    color: '#e00',
    fontSize: 13,
    marginTop: -8,
    marginBottom: 10,
  },
  button: {
    backgroundColor: '#000',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  socialButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#000',
    marginTop: 8,
  },
  socialButtonText: {
    color: '#000',
    fontSize: 16,
    fontWeight: '600',
  },
  switchText: {
    color: '#007AFF',
    textAlign: 'center',
    marginTop: 16,
    fontSize: 14,
  },
});
