// Funções recentes que a aplicação (ou o Vue, o Vue Router e o Pinia) usa e faltam nos browsers mais antigos que
// suportamos (Chrome 64, iOS 12: ver vite.config.js). Só se descarrega quando falta alguma (src/util/compatibilidade.js):
// os browsers actuais não pagam nada por isto.
import 'core-js/actual/array/at';
import 'core-js/actual/string/at';
import 'core-js/actual/array/find-last';
import 'core-js/actual/array/find-last-index';
import 'core-js/actual/array/to-sorted';
import 'core-js/actual/array/to-reversed';
import 'core-js/actual/array/to-spliced';
import 'core-js/actual/array/with';
import 'core-js/actual/array/flat';
import 'core-js/actual/array/flat-map';
import 'core-js/actual/object/from-entries';
import 'core-js/actual/object/has-own';
import 'core-js/actual/object/group-by';
import 'core-js/actual/global-this';
import 'core-js/actual/queue-microtask';
import 'core-js/actual/promise/all-settled';
import 'core-js/actual/promise/finally';
import 'core-js/actual/string/replace-all';
import 'core-js/actual/string/match-all';
import 'core-js/actual/string/trim-start';
import 'core-js/actual/string/trim-end';
