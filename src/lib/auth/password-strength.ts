// Password strength and weak-password checks, shared by the activation form and
// the Server Action. No server-only code here, and no network request.

export type PasswordScore = 0 | 1 | 2 | 3 | 4;

export const PASSWORD_MAX_LENGTH = 128;

export type PasswordAccount = {
  name?: string;
  email?: string;
};

// A bundled list of the most common passwords, in lowercase ASCII. Substitutions
// such as @ for a or 0 for o are folded before lookup, so p@ssw0rd is refused.
export const COMMON_PASSWORDS = `
123456 1234567 12345678 123456789 1234567890 12345 1234 123123 121212
112233 111111 000000 00000000 654321 666666 888888 999999 159753 147258369
0123456789 0987654321 102030 1029384756 123321 123456a 123qwe 1q2w3e4r
1qaz2wsx 1qaz2wsx3edc 1qwerty 654123 778899 987654 987654321 9876543210

password password1 password12 password123 password1234 passw0rd
passw0rd1 passw0rd123 pass pass123 pass1234
motdepasse motdepasse1 motdepasse123 motdepasse2024 motdepasse2025
motdepasse2026 mdp mdp123 mot2passe

qwerty qwerty1 qwerty12 qwerty123 qwertyuiop qwertyuiopasdfghjkl
qwertyuiopasdfghjklzxcvbnm qwer1234 qweasd qweasdzxc qwe123 qazwsx qazwsxedc
azerty azerty1 azerty12 azerty123 azertyuiop azertyuiopqsdfghjklm
azertyuiopqsdfghjklmwxcvbn azer1234 azer qsdfgh
asdfgh asdfghjkl asdfghjk asdf1234 asdfghjklm zxcvbnm zxcvbn zxcvbnm123
poiuytrewq lkjhgfdsa mnbvcxz

admin admin1 admin123 admin1234 administrator administrateur root root123
superadmin superuser user user123 user1234 guest guest123 demo demo123 test
test1 test123 test1234 testing system sysadmin passwd master master123
manager login login123 account compte

welcome welcome1 welcome123 bienvenue bienvenue1 bonjour bonjour1
hello hello123 hello1 salut salut123 coucou

letmein letmein123 iloveyou iloveyou1 iloveyou2 trustno1 sunshine sunshine1
princess princess1 princess123 monkey monkey1 dragon dragon1 football football1
baseball baseball1 soccer hockey basketball tennis rugby
shadow shadow1 superhero batman batman123 superman superman123 spiderman
starwars pokemon pokemon1 naruto whatever freedom
abc123 abc1234 abcdef abcd1234 abcdefg abcdefgh abcdefghij
iloveu myspace blink182 hunter ranger killer
secret secret1 secret123 secrets qwertyui
opensesame open123 access access123
changeme change123 default default123 temporary temp123
computer internet samsung google oracle windows linux
trustme loveme love123 lovelove ilovemylife

soleil soleil123 soleil2024 bonjour2024 bonjour2025 calais etoile etoilegym
etoilegym123 gym gym123 gymnase sport sport123 football2024 rugby123
fromage chocolat chocolat123 fraise cerise banane mangue orange pomme
baguette croissant macaron citron vanille caramel
france france123 french french123 paris marseille lyon toulouse
lundi mardi mercredi jeudi vendredi samedi dimanche
janvier fevrier mars avril mai juin juillet aout septembre octobre novembre
decembre printemps ete automne hiver
famille amour amitie plaisir vacances vacance voyage voyage123
maison maison123 jardin jardin123 chien chien123 chat chat123
voiture voiture123 velo velo123 train avion
musique musique123 danse danse123 cinema lecture
footballer supporter equipe equipe123 coach coach123

zaq12wsx xsw23edc cde34rfv vfr45tgb bgt56yhn nhy67ujm mju78ik
poiuytrewq123 lkjhgfdsa123 mnbvcxzasdf
qwedsa qwdqwd dddddd ffffff gggggg hhhhhh jjjjjj kkkkkk llllll
mmmmmm nnnnnn pppppp qqqqqq rrrrrr tttttt uuuuuu vvvvvv wwwwww xxxxxx
yyyyyy zzzzzz 11111111 222222 333333 444444 555555 777777
696969 6969 676767 686868 101010 202020 303030 404040
505050 707070 808080 909090 12344321 1234554321 123456789a 123456789q
`
  .trim()
  .split(/\s+/);

const commonPasswords = new Set(
  COMMON_PASSWORDS.map((word) => word.toLowerCase()),
);

const LEET: Record<string, string> = {
  "@": "a",
  "4": "a",
  "8": "b",
  "3": "e",
  "9": "g",
  "0": "o",
  $: "s",
  "5": "s",
  "7": "t",
  "2": "z",
};

const KEYBOARD_ROWS = [
  "abcdefghijklmnopqrstuvwxyz",
  "0123456789",
  "qwertyuiop",
  "azertyuiop",
  "asdfghjkl",
  "qsdfghjklm",
  "zxcvbnm",
  "wxcvbn",
];

function fold(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function decodeLeet(value: string, oneAs: "i" | "l") {
  let decoded = "";
  for (const character of value) {
    if (character === "1") {
      decoded += oneAs;
    } else {
      decoded += LEET[character] ?? character;
    }
  }
  return decoded;
}

function compact(value: string) {
  return value.replace(/[^a-z0-9]/g, "");
}

// The password as written, without accents or case, and with common letter
// substitutions read back as letters. Both forms are tried with and without
// surrounding punctuation and internal separators.
function candidateForms(password: string) {
  const folded = fold(password);
  const trailingDigits = /\d+$/.exec(folded)?.[0] ?? "";
  const withoutTrailingDigits = trailingDigits
    ? folded.slice(0, -trailingDigits.length)
    : folded;
  const forms = new Set<string>();
  const add = (form: string) => {
    forms.add(form);
    const trimmed = form.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
    if (trimmed) forms.add(trimmed);
    const joined = compact(form);
    if (joined) forms.add(joined);
  };
  for (const oneAs of ["i", "l"] as const) {
    add(folded);
    add(decodeLeet(folded, oneAs));
    add(decodeLeet(withoutTrailingDigits, oneAs) + trailingDigits);
  }
  return forms;
}

function isCommonForm(form: string) {
  if (commonPasswords.has(form)) return true;
  const suffix = /^([a-z]+)\d{1,4}$/.exec(form);
  return suffix !== null && commonPasswords.has(suffix[1] ?? "");
}

export function isCommonPassword(password: string) {
  for (const form of candidateForms(password)) {
    if (isCommonForm(form)) return true;
  }
  return false;
}

// Four identical characters in a row, or a short block repeated three times.
export function hasRepeatedPattern(password: string) {
  const folded = fold(password);
  if (/(.)\1{3,}/u.test(folded)) return true;
  for (let size = 2; size * 3 <= folded.length; size += 1) {
    for (let start = 0; start + size * 3 <= folded.length; start += 1) {
      const block = folded.slice(start, start + size);
      if (
        folded.startsWith(block, start + size) &&
        folded.startsWith(block, start + size * 2)
      ) {
        return true;
      }
    }
  }
  return false;
}

// Four characters in a row following each other in the alphabet or the digits,
// or six on a keyboard row, ascending or descending.
export function hasSequentialPattern(password: string) {
  const folded = fold(password);
  let run = 1;
  let step = 0;
  for (let index = 1; index < folded.length; index += 1) {
    const previous = folded.charCodeAt(index - 1);
    const current = folded.charCodeAt(index);
    const sameKind =
      (previous >= 48 && previous <= 57 && current >= 48 && current <= 57) ||
      (previous >= 97 && previous <= 122 && current >= 97 && current <= 122);
    const difference = current - previous;
    if (sameKind && Math.abs(difference) === 1) {
      run = difference === step ? run + 1 : 2;
      step = difference;
      if (run >= 4) return true;
    } else {
      run = 1;
      step = 0;
    }
  }
  for (let index = 0; index <= folded.length - 6; index += 1) {
    const window = folded.slice(index, index + 6);
    for (const row of KEYBOARD_ROWS) {
      if (
        row.includes(window) ||
        [...row].reverse().join("").includes(window)
      ) {
        return true;
      }
    }
  }
  return false;
}

type IdentityNeedle = {
  value: string;
  allowSubstring: boolean;
};

function identityNeedles({ name = "", email = "" }: PasswordAccount) {
  const needles = new Map<string, IdentityNeedle>();
  const add = (value: string, minimumLength: number) => {
    const joined = compact(fold(value));
    if (joined.length >= minimumLength && !needles.has(joined)) {
      // Short needles match only a whole token, so a name like Eva does not
      // refuse « chevalier » by matching the three letters inside a word.
      needles.set(joined, {
        value: joined,
        allowSubstring: joined.length >= 4,
      });
    }
  };
  const addWhole = (value: string) => add(value, 3);
  addWhole(name);
  for (const part of fold(name).split(/[^a-z0-9]+/)) {
    add(part, 4);
  }
  const localPart = email.split("@")[0] ?? "";
  addWhole(localPart);
  for (const part of fold(localPart).split(/[._]+/)) {
    add(part, 4);
  }
  return [...needles.values()];
}

export function containsAccountInfo(
  password: string,
  account: PasswordAccount,
) {
  const needles = identityNeedles(account);
  if (needles.length === 0) return false;
  const forms = [...candidateForms(password)];
  const tokens = new Set(
    fold(password)
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );
  return needles.some(({ value, allowSubstring }) =>
    allowSubstring
      ? forms.some((form) => form.includes(value))
      : tokens.has(value),
  );
}

function characterClasses(password: string) {
  let classes = 0;
  if (/\p{Ll}/u.test(password)) classes += 1;
  if (/\p{Lu}/u.test(password)) classes += 1;
  if (/\p{Nd}/u.test(password)) classes += 1;
  if (/[^\p{L}\p{N}]/u.test(password)) classes += 1;
  return classes;
}

// 0: empty, 1: weak or refused, 2: medium, 3: strong, 4: very strong.
export function scorePassword(
  password: string,
  minimumLength = 12,
): PasswordScore {
  if (password.length === 0) return 0;
  if (password.length > PASSWORD_MAX_LENGTH) return 1;
  if (password.length < minimumLength) return 1;
  if (
    isCommonPassword(password) ||
    hasRepeatedPattern(password) ||
    hasSequentialPattern(password)
  ) {
    return 1;
  }
  const classes = characterClasses(password);
  if (password.length >= 20) return 4;
  if (password.length >= 16 && classes >= 2) return 4;
  if (classes >= 3) return 4;
  if (password.length >= 16 || classes >= 2) return 3;
  return 2;
}
