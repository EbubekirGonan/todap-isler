import { useState, type FormEvent } from 'react';
import {
  closeSurvey,
  createSurvey,
  getSurvey,
  getSurveyResults,
  listSurveys,
  submitSurveyResponse,
  type NewSurvey,
  type SurveyAnswerInput,
  type SurveyDetail,
  type SurveyQuestionType,
  type SurveyResults,
} from '../api';
import { useLoad } from '../useLoad';
import { Sheet } from './Sheet';
import { Spinner } from './Spinner';

const QUESTION_TYPE_LABELS: Record<SurveyQuestionType, string> = {
  single_choice: 'Tek seçim',
  multiple_choice: 'Çoklu seçim',
  short_text: 'Kısa yanıt',
  long_text: 'Uzun yanıt',
  rating: '1–5 puanlama',
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Istanbul',
  }).format(new Date(value));
}

export function SurveyScreen() {
  const [version, setVersion] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { data, error, loading } = useLoad(listSurveys, `surveys:${version}`);

  if (selectedId) {
    return (
      <SurveyDetailScreen
        key={selectedId}
        surveyId={selectedId}
        onBack={() => setSelectedId(null)}
        onChanged={() => setVersion((current) => current + 1)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Anketler</h1>
          <p className="mt-1 text-sm text-slate-600">Anket oluşturun, yanıtlayın ve sonuçları inceleyin.</p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="shrink-0 rounded-lg bg-violet-700 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-800"
        >
          + Anket oluştur
        </button>
      </div>

      {loading ? <Spinner /> : error ? (
        <p role="alert" className="text-red-700">{error}</p>
      ) : !data || data.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
          Henüz anket yok. İlk anketi siz oluşturabilirsiniz.
        </p>
      ) : (
        <ul className="space-y-3">
          {data.map((survey) => (
            <li key={survey.id}>
              <button
                type="button"
                onClick={() => setSelectedId(survey.id)}
                className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-violet-300 hover:shadow"
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="font-semibold text-slate-900">{survey.title}</span>
                  <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${survey.isClosed ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-800'}`}>
                    {survey.isClosed ? 'Kapalı' : 'Açık'}
                  </span>
                </span>
                {survey.description && <span className="mt-2 block line-clamp-2 text-sm text-slate-600">{survey.description}</span>}
                <span className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>{survey.createdBy}</span>
                  <span>{survey.isAnonymous ? 'Anonim' : 'İsimli'}</span>
                  {survey.hasResponded && <span>Yanıtınız kaydedildi</span>}
                  {survey.responseCount !== null && <span>{survey.responseCount} yanıt</span>}
                  {survey.closesAt && !survey.isClosed && <span>Kapanış: {formatDate(survey.closesAt)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <SurveyForm
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            setVersion((current) => current + 1);
          }}
        />
      )}
    </div>
  );
}

type DraftQuestion = {
  key: number;
  prompt: string;
  type: SurveyQuestionType;
  options: string[];
};

function isChoiceType(type: SurveyQuestionType): boolean {
  return type === 'single_choice' || type === 'multiple_choice';
}

type AnswerDraft = { selectedOptionIds: string[]; textValue: string; ratingValue: number | null };

function answerDraft(survey: SurveyDetail, answers: Record<string, AnswerDraft>, questionId: string): AnswerDraft {
  const edited = answers[questionId];
  if (edited) return edited;
  const saved = survey.myAnswers.find((answer) => answer.questionId === questionId);
  return {
    selectedOptionIds: saved?.selectedOptionIds ?? [],
    textValue: saved?.textValue ?? '',
    ratingValue: saved?.ratingValue ?? null,
  };
}

function SurveyForm({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [closesAt, setClosesAt] = useState('');
  const [questions, setQuestions] = useState<DraftQuestion[]>([
    { key: 1, prompt: '', type: 'single_choice', options: ['', ''] },
  ]);
  const [nextKey, setNextKey] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = Boolean(
    title
    || description
    || isAnonymous
    || closesAt
    || questions.some((question) => question.prompt || question.type !== 'single_choice' || question.options.some(Boolean)),
  );

  function updateQuestion(key: number, patch: Partial<DraftQuestion>) {
    setQuestions((current) => current.map((question) => question.key === key ? { ...question, ...patch } : question));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input: NewSurvey = {
      title: title.trim(),
      description: description.trim() || null,
      isAnonymous,
      closesAt: closesAt || null,
      questions: questions.map(({ prompt, type, options }) => ({
        prompt: prompt.trim(),
        type,
        options: isChoiceType(type) ? options.map((option) => option.trim()) : [],
      })),
    };
    if (input.questions.some((question) => isChoiceType(question.type) && question.options.some((option) => !option))) {
      setError('Seçenekleri boş bırakmayın.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await createSurvey(input);
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anket oluşturulamadı. Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="Yeni anket" onClose={onClose} dirty={dirty}>
      <form onSubmit={handleSubmit} className="space-y-5">
        <label className="block text-sm font-medium text-slate-800">
          Anket başlığı
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            required
            autoFocus
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>

        <label className="block text-sm font-medium text-slate-800">
          Açıklama (isteğe bağlı)
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2000}
            rows={3}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>

        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={isAnonymous}
            onChange={(event) => setIsAnonymous(event.target.checked)}
            className="mt-0.5 size-4 accent-violet-700"
          />
          <span>
            Anonim anket
            <span className="mt-0.5 block text-xs text-slate-500">Yanıt adları gösterilmez. Tek yanıt ve düzenleme için sistem üyeyle yanıtı eşleştirir.</span>
          </span>
        </label>

        <label className="block text-sm font-medium text-slate-800">
          Kapanış zamanı (isteğe bağlı)
          <input
            type="datetime-local"
            value={closesAt}
            onChange={(event) => setClosesAt(event.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>

        <div className="space-y-4">
          <h2 className="font-semibold text-slate-900">Sorular</h2>
          {questions.map((question, index) => (
            <fieldset key={question.key} className="space-y-3 rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <legend className="font-medium text-slate-800">Soru {index + 1}</legend>
                {questions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setQuestions((current) => current.filter((item) => item.key !== question.key))}
                    className="text-sm text-red-700 hover:underline"
                  >
                    Soruyu kaldır
                  </button>
                )}
              </div>
              <input
                type="text"
                aria-label={`Soru ${index + 1}`}
                value={question.prompt}
                onChange={(event) => updateQuestion(question.key, { prompt: event.target.value })}
                maxLength={300}
                placeholder="Sorunuzu yazın"
                required
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-base"
              />
              <select
                aria-label={`Soru ${index + 1} türü`}
                value={question.type}
                onChange={(event) => {
                  const type = event.target.value as SurveyQuestionType;
                  updateQuestion(question.key, { type, options: isChoiceType(type) ? ['', ''] : [] });
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base"
              >
                {Object.entries(QUESTION_TYPE_LABELS).map(([type, label]) => (
                  <option key={type} value={type}>{label}</option>
                ))}
              </select>

              {isChoiceType(question.type) && (
                <div className="space-y-2">
                  {question.options.map((option, optionIndex) => (
                    <div key={optionIndex} className="flex gap-2">
                      <input
                        type="text"
                        aria-label={`Soru ${index + 1}, seçenek ${optionIndex + 1}`}
                        value={option}
                        onChange={(event) => updateQuestion(question.key, {
                          options: question.options.map((item, currentIndex) => currentIndex === optionIndex ? event.target.value : item),
                        })}
                        maxLength={100}
                        placeholder={`Seçenek ${optionIndex + 1}`}
                        required
                        className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-base"
                      />
                      {question.options.length > 2 && (
                        <button
                          type="button"
                          aria-label={`Seçenek ${optionIndex + 1} kaldır`}
                          onClick={() => updateQuestion(question.key, { options: question.options.filter((_, currentIndex) => currentIndex !== optionIndex) })}
                          className="rounded px-2 text-slate-500 hover:bg-slate-100"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                  {question.options.length < 10 && (
                    <button
                      type="button"
                      onClick={() => updateQuestion(question.key, { options: [...question.options, ''] })}
                      className="text-sm font-medium text-violet-800 hover:underline"
                    >
                      + Seçenek ekle
                    </button>
                  )}
                </div>
              )}
            </fieldset>
          ))}
          {questions.length < 30 && (
            <button
              type="button"
              onClick={() => {
                setQuestions((current) => [...current, { key: nextKey, prompt: '', type: 'single_choice', options: ['', ''] }]);
                setNextKey((current) => current + 1);
              }}
              className="w-full rounded-lg border border-dashed border-violet-300 px-3 py-2 text-sm font-medium text-violet-800 hover:bg-violet-50"
            >
              + Soru ekle
            </button>
          )}
        </div>

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-md bg-violet-700 px-4 py-3 font-medium text-white hover:bg-violet-800 disabled:opacity-50"
        >
          {busy ? 'Oluşturuluyor…' : 'Anketi oluştur'}
        </button>
      </form>
    </Sheet>
  );
}

function SurveyDetailScreen({
  surveyId,
  onBack,
  onChanged,
}: {
  surveyId: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [results, setResults] = useState<SurveyResults | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: survey, error: loadError, loading } = useLoad(
    () => getSurvey(surveyId),
    `survey:${surveyId}:${version}`,
  );

  async function showResults() {
    setBusy(true);
    setError(null);
    try {
      setResults(await getSurveyResults(surveyId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sonuçlar yüklenemedi.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!survey) return;
    for (const question of survey.questions) {
      const answer = answerDraft(survey, answers, question.id);
      if (isChoiceType(question.type) && answer.selectedOptionIds.length === 0) {
        setError('Her seçim sorusu için en az bir seçenek işaretleyin.');
        return;
      }
      if ((question.type === 'short_text' || question.type === 'long_text') && !answer.textValue.trim()) {
        setError('Metin sorularının yanıtı boş bırakılamaz.');
        return;
      }
      if (question.type === 'rating' && answer.ratingValue === null) {
        setError('Her puanlama sorusuna yanıt verin.');
        return;
      }
    }
    const payload: SurveyAnswerInput[] = survey.questions.map((question) => {
      const answer = answerDraft(survey, answers, question.id);
      return {
        questionId: question.id,
        selectedOptionIds: answer.selectedOptionIds,
        textValue: answer.textValue || null,
        ratingValue: answer.ratingValue,
      };
    });
    setBusy(true);
    setError(null);
    try {
      await submitSurveyResponse(survey.id, payload);
      setAnswers({});
      setVersion((current) => current + 1);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yanıt kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  }

  async function handleClose() {
    if (!survey || !window.confirm('Anketi kapatmak istiyor musunuz? Kapatıldıktan sonra yanıtlar düzenlenemez.')) return;
    setBusy(true);
    setError(null);
    try {
      await closeSurvey(survey.id);
      setVersion((current) => current + 1);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anket kapatılamadı.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Spinner />;
  if (loadError && !survey) {
    return (
      <div className="space-y-3">
        <button type="button" onClick={onBack} className="text-sm font-medium text-violet-800">‹ Anketlere dön</button>
        <p role="alert" className="text-red-700">{loadError}</p>
      </div>
    );
  }
  if (!survey) return null;

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="text-sm font-medium text-violet-800 hover:underline">‹ Anketlere dön</button>
      <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">{survey.title}</h1>
            <p className="mt-1 text-xs text-slate-500">
              {survey.createdBy} · {survey.isAnonymous ? 'Anonim anket' : 'İsimli anket'} · {survey.isClosed ? 'Kapalı' : 'Açık'}
            </p>
          </div>
          {survey.canManage && !survey.isClosed && (
            <button type="button" onClick={() => void handleClose()} disabled={busy} className="shrink-0 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 disabled:opacity-50">
              Anketi kapat
            </button>
          )}
        </div>
        {survey.description && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{survey.description}</p>}
        {survey.closesAt && !survey.isClosed && (
          <p className="mt-2 text-xs text-slate-500">Kapanış: {formatDate(survey.closesAt)}</p>
        )}
        {survey.isAnonymous && (
          <p className="mt-3 rounded-lg bg-violet-50 p-3 text-xs text-violet-900">
            Yanıt adları uygulamada gösterilmez. Tek yanıt ve düzenleme için sistem üyeyle yanıtı eşleştirir.
          </p>
        )}
      </article>

      {results ? (
        <SurveyResultsView results={results} />
      ) : (
        <>
          <form onSubmit={handleSubmit} className="space-y-4">
            {survey.questions.map((question, index) => {
              const answer = answerDraft(survey, answers, question.id);
              return (
                <fieldset key={question.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <legend className="font-semibold text-slate-900">{index + 1}. {question.prompt}</legend>
                  <p className="text-xs text-slate-500">{QUESTION_TYPE_LABELS[question.type]}</p>
                  {question.type === 'single_choice' && question.options.map((option) => (
                    <label key={option.id} className="flex items-center gap-2 text-sm text-slate-800">
                      <input
                        type="radio"
                        name={`question-${question.id}`}
                        required
                        checked={answer.selectedOptionIds.includes(option.id)}
                        disabled={survey.isClosed || busy}
                        onChange={() => setAnswers((current) => ({ ...current, [question.id]: { ...answer, selectedOptionIds: [option.id] } }))}
                        className="size-4 accent-violet-700"
                      />
                      {option.label}
                    </label>
                  ))}
                  {question.type === 'multiple_choice' && question.options.map((option) => (
                    <label key={option.id} className="flex items-center gap-2 text-sm text-slate-800">
                      <input
                        type="checkbox"
                        checked={answer.selectedOptionIds.includes(option.id)}
                        disabled={survey.isClosed || busy}
                        onChange={(event) => setAnswers((current) => ({
                          ...current,
                          [question.id]: {
                            ...answer,
                            selectedOptionIds: event.target.checked
                              ? [...answer.selectedOptionIds, option.id]
                              : answer.selectedOptionIds.filter((id) => id !== option.id),
                          },
                        }))}
                        className="size-4 accent-violet-700"
                      />
                      {option.label}
                    </label>
                  ))}
                  {(question.type === 'short_text' || question.type === 'long_text') && (
                    question.type === 'short_text' ? (
                      <input
                        type="text"
                        value={answer.textValue}
                        maxLength={500}
                        required
                        disabled={survey.isClosed || busy}
                        onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: { ...answer, textValue: event.target.value } }))}
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-base disabled:bg-slate-100"
                      />
                    ) : (
                      <textarea
                        value={answer.textValue}
                        maxLength={5000}
                        rows={4}
                        required
                        disabled={survey.isClosed || busy}
                        onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: { ...answer, textValue: event.target.value } }))}
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-base disabled:bg-slate-100"
                      />
                    )
                  )}
                  {question.type === 'rating' && (
                    <div className="flex gap-3">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <label key={value} className="flex items-center gap-1 text-sm text-slate-800">
                          <input
                            type="radio"
                            name={`question-${question.id}`}
                            required
                            checked={answer.ratingValue === value}
                            disabled={survey.isClosed || busy}
                            onChange={() => setAnswers((current) => ({ ...current, [question.id]: { ...answer, ratingValue: value } }))}
                            className="size-4 accent-violet-700"
                          />
                          {value}
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>
              );
            })}
            {!survey.isClosed && (
              <button type="submit" disabled={busy} className="w-full rounded-lg bg-violet-700 px-4 py-3 font-semibold text-white hover:bg-violet-800 disabled:opacity-50">
                {busy ? 'Kaydediliyor…' : survey.hasResponded ? 'Yanıtımı güncelle' : 'Yanıtı gönder'}
              </button>
            )}
          </form>
          {survey.canViewResults && (
            <button type="button" disabled={busy} onClick={() => void showResults()} className="w-full rounded-lg border border-violet-300 bg-white px-4 py-3 font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-50">
              {busy ? 'Yükleniyor…' : 'Sonuçları görüntüle'}
            </button>
          )}
        </>
      )}
      {results && (
        <button type="button" onClick={() => setResults(null)} className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Ankete dön
        </button>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

function SurveyResultsView({ results }: { results: SurveyResults }) {
  return (
    <section className="space-y-4" aria-label="Anket sonuçları">
      <p className="text-sm font-medium text-slate-700">{results.responseCount} yanıt</p>
      {results.questions.map((question) => (
        <article key={question.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div>
            <h2 className="font-semibold text-slate-900">{question.prompt}</h2>
            <p className="mt-1 text-xs text-slate-500">{QUESTION_TYPE_LABELS[question.type]}</p>
          </div>
          {(question.type === 'single_choice' || question.type === 'multiple_choice') && (
            <ul className="space-y-2">
              {question.options.map((option) => {
                const percent = results.responseCount ? Math.round((option.count / results.responseCount) * 100) : 0;
                return (
                  <li key={option.id}>
                    <div className="flex justify-between gap-2 text-sm">
                      <span>{option.label}</span>
                      <span className="shrink-0 text-slate-600">{option.count} · {percent}%</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100">
                      <div className="h-2 rounded-full bg-violet-600" style={{ width: `${percent}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {question.type === 'rating' && (
            <div className="space-y-2 text-sm text-slate-700">
              <p>Ortalama: {question.ratingAverage === null ? '—' : question.ratingAverage.toFixed(1)} / 5</p>
              <p>{question.ratingCounts.map((item) => `${item.value}: ${item.count}`).join(' · ') || 'Henüz yanıt yok'}</p>
            </div>
          )}
          {(question.type === 'short_text' || question.type === 'long_text') && (
            <ul className="space-y-2">
              {question.textResponses.length > 0
                ? question.textResponses.map((text, index) => (
                  <li key={index} className="whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm text-slate-700">{text}</li>
                ))
                : (
                  <li className="text-sm text-slate-500">
                    {results.responseCount > 0
                      ? `${results.responseCount} yanıt · Metin yanıtlarının içeriğini yalnızca anketi oluşturan ve yöneticiler görebilir.`
                      : 'Henüz yanıt yok.'}
                  </li>
                )}
            </ul>
          )}
        </article>
      ))}
      {results.canSeeIndividualResponses && results.individualResponses.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer font-semibold text-slate-900">Bireysel yanıtlar</summary>
          <ul className="mt-3 space-y-3">
            {results.individualResponses.map((response, index) => (
              <li key={index} className="rounded-lg bg-slate-50 p-3">
                <p className="font-medium text-slate-800">{response.respondentName ?? 'Anonim yanıt'}</p>
                <ul className="mt-2 space-y-2">
                  {response.answers.map((answer) => (
                    <li key={answer.questionId} className="text-sm text-slate-700">
                      <span className="font-medium">{answer.prompt}: </span>
                      {answer.textValue ?? (answer.ratingValue !== null
                        ? `${answer.ratingValue} / 5`
                        : answer.optionLabels.join(', '))}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
