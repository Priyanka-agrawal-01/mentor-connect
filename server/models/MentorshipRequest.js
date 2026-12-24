// Mentorship Request Model
const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const MentorshipRequestSchema = new Schema({
    student: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    mentor: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    message: {
        type: String,
        required: true,
        trim: true
    },
    goals: {
        type: String,
        required: true,
        trim: true
    },
    duration: {
        type: String,
        required: true
    },
    status: {
        type: String,
        enum: ['pending', 'accepted', 'declined'],
        default: 'pending'
    },
    respondedAt: {
        type: Date
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

// A student can have only one unanswered request per mentor, even if the form is submitted twice at once
MentorshipRequestSchema.index(
    { student: 1, mentor: 1 },
    { unique: true, partialFilterExpression: { status: 'pending' } }
);

module.exports = mongoose.model('MentorshipRequest', MentorshipRequestSchema);
